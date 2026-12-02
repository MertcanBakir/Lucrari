import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { Platform } from 'react-native';

import { haptics as Haptics } from '@/services/feedback/haptics';
import { searchInstrumentsDetailed, type InstrumentWithPrice } from '@/services/portfolio/instrument-service';
import type { ExtendedMarketType, PortfolioPosition, TransactionType } from '@/types/database';
import type { MutationIntent } from '@/utils/mutation-intent';
import { formatTradePrice } from '@/utils/portfolio-trade';

type TxModeType = TransactionType;

interface OwnedInstrumentWithPrice extends InstrumentWithPrice {
  ownedQuantity: number;
}

interface TransactionSelectionOptions {
  visible: boolean;
  initialType: TransactionType;
  positions: PortfolioPosition[];
  intentRef: RefObject<MutationIntent | null>;
}

const PAGE_SIZE = 20;

/** Owns catalog requests and the buy/sell selection state used by the transaction form. */
export function useTransactionSelection({ visible, initialType, positions, intentRef }: TransactionSelectionOptions) {
  const [txType, setTxType] = useState<TxModeType>(initialType);
  const [txCategory, setTxCategory] = useState<ExtendedMarketType>('BIST100');
  const [txSearchQuery, setTxSearchQuery] = useState<string>('');
  const [selectedInstrument, setSelectedInstrument] = useState<InstrumentWithPrice | null>(null);
  const [catalogInstruments, setCatalogInstruments] = useState<InstrumentWithPrice[]>([]);
  const [catalogOffset, setCatalogOffset] = useState<number>(0);
  const [hasMoreCatalog, setHasMoreCatalog] = useState<boolean>(true);
  const [isLoadingCatalog, setIsLoadingCatalog] = useState<boolean>(false);
  const [isLoadingMoreCatalog, setIsLoadingMoreCatalog] = useState<boolean>(false);
  const [catalogError, setCatalogError] = useState<string | null>(null);

  const [quantityInput, setQuantityInput] = useState<string>('100');
  const [priceInput, setPriceInput] = useState<string>('');

  const searchDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const searchRequestIdRef = useRef<number>(0);
  const loadingMoreRef = useRef(false);

  // Map owned positions to InstrumentWithPrice format
  const ownedInstruments: OwnedInstrumentWithPrice[] = useMemo(() => {
    if (!positions || positions.length === 0) return [];
    return positions
      .filter((p) => Number(p.quantity) > 0)
      .map((p) => ({
        id: p.instrument_id,
        market: p.market,
        symbol: p.symbol,
        companyName: p.company_name || p.symbol,
        assetType:
          p.market === 'CRYPTO'
            ? 'crypto'
            : p.market === 'TEFAS'
              ? 'fund'
              : p.market === 'FX'
                ? 'fx'
                : 'stock',
        currency: p.currency,
        price: p.latest_price != null ? Number(p.latest_price) : null,
        hasPrice: p.latest_price != null && Number(p.latest_price) > 0,
        priceAt: p.price_at,
        changePercent: p.change_percent != null ? Number(p.change_percent) : null,
        changeAmount: p.change_amount != null ? Number(p.change_amount) : null,
        isStale: Boolean(p.price_is_stale),
        staleReason: p.price_is_stale ? 'STALE_DATA' : null,
        ownedQuantity: Number(p.quantity),
      }));
  }, [positions]);

  // Filtered owned positions for SELL mode based on category & query
  const filteredOwnedInstruments = useMemo(() => {
    if (txType !== 'SELL') return [];
    let items = ownedInstruments;
    if (txCategory !== 'ALL') {
      items = items.filter((inst) => inst.market === txCategory);
    }
    if (txSearchQuery.trim()) {
      const q = txSearchQuery.trim().toUpperCase();
      items = items.filter(
        (inst) =>
          inst.symbol.toUpperCase().includes(q) ||
          inst.companyName.toUpperCase().includes(q)
      );
    }
    return items;
  }, [txType, ownedInstruments, txCategory, txSearchQuery]);

  // Matching owned position for the currently selected instrument
  const matchingOwnedPosition = useMemo(() => {
    if (txType !== 'SELL' || !selectedInstrument) return null;
    return ownedInstruments.find((o) => o.id === selectedInstrument.id) || null;
  }, [txType, selectedInstrument, ownedInstruments]);

  const maxOwnedQuantity = matchingOwnedPosition ? matchingOwnedPosition.ownedQuantity : 0;

  // Initialize defaults on open
  useEffect(() => {
    if (visible) {
      setTxType(initialType);
      intentRef.current = null;
      setTxSearchQuery('');

      if (initialType === 'SELL') {
        if (ownedInstruments.length > 0) {
          const first = ownedInstruments[0];
          setSelectedInstrument(first);
          setPriceInput(first.hasPrice && first.price !== null ? formatTradePrice(first.price, first.market) : '');
          setQuantityInput(String(first.ownedQuantity));
        } else {
          setSelectedInstrument(null);
          setPriceInput('');
          setQuantityInput('0');
        }
      } else if (initialType === 'BUY') {
        setQuantityInput('100');
      }
    }
  }, [visible, initialType, ownedInstruments, intentRef]);

  // Load catalog instruments for the active category / search query with out-of-order race prevention
  const loadCatalog = useCallback(async (category: ExtendedMarketType, query: string) => {
    const currentRequestId = ++searchRequestIdRef.current;
    loadingMoreRef.current = false;
    setIsLoadingMoreCatalog(false);
    setIsLoadingCatalog(true);
    setCatalogError(null);

    try {
      const result = await searchInstrumentsDetailed(
        query,
        category === 'ALL' ? undefined : category,
        PAGE_SIZE,
        0
      );

      if (currentRequestId !== searchRequestIdRef.current) return;

      if (result.error) {
        setCatalogError(result.error);
        setCatalogInstruments([]);
        setSelectedInstrument(null);
        setHasMoreCatalog(false);
        return;
      }

      setCatalogInstruments(result.items);
      setCatalogOffset(result.items.length);
      setHasMoreCatalog(result.hasMore);

      if (result.items.length > 0) {
        setSelectedInstrument((prev) => {
          if (prev && result.items.some((r) => r.id === prev.id)) return prev;
          const first = result.items[0];
          setPriceInput(first.hasPrice && first.price !== null ? formatTradePrice(first.price, first.market) : '');
          return first;
        });
      } else {
        // Zero search results: clear previously selected instrument
        setSelectedInstrument(null);
        setPriceInput('');
      }
    } catch {
      if (currentRequestId === searchRequestIdRef.current) {
        setCatalogError('Piyasa verileri yüklenirken bir sorun oluştu.');
        setCatalogInstruments([]);
        setSelectedInstrument(null);
        setHasMoreCatalog(false);
      }
    } finally {
      if (currentRequestId === searchRequestIdRef.current) {
        setIsLoadingCatalog(false);
      }
    }
  }, []);

  // Trigger search when category or query changes (BUY mode only)
  useEffect(() => {
    const requestIdRef = searchRequestIdRef;
    if (searchDebounceRef.current) clearTimeout(searchDebounceRef.current);

    if (visible && txType === 'BUY') {
      searchDebounceRef.current = setTimeout(() => {
        void loadCatalog(txCategory, txSearchQuery);
      }, 250);
    }

    return () => {
      if (searchDebounceRef.current) clearTimeout(searchDebounceRef.current);
      // Invalidate in-flight requests as soon as the query, category, mode, or visibility changes.
      requestIdRef.current++;
    };
  }, [visible, txType, txCategory, txSearchQuery, loadCatalog]);

  const handleLoadMoreCatalog = async () => {
    if (loadingMoreRef.current || !hasMoreCatalog || txSearchQuery.trim() || txType === 'SELL' || !visible) return;

    loadingMoreRef.current = true;
    const currentRequestId = searchRequestIdRef.current;
    setIsLoadingMoreCatalog(true);
    try {
      const result = await searchInstrumentsDetailed(
        txSearchQuery,
        txCategory === 'ALL' ? undefined : txCategory,
        PAGE_SIZE,
        catalogOffset
      );
      if (currentRequestId !== searchRequestIdRef.current) return;
      setCatalogInstruments((prev) => [...prev, ...result.items]);
      setCatalogOffset((prev) => prev + result.items.length);
      setHasMoreCatalog(result.hasMore);
    } catch {
      // Ignore pagination errors
    } finally {
      if (currentRequestId === searchRequestIdRef.current) {
        loadingMoreRef.current = false;
        setIsLoadingMoreCatalog(false);
      }
    }
  };

  const handleSelectTxType = (type: TxModeType) => {
    if (Platform.OS !== 'web') {
      try {
        Haptics.selectionAsync();
      } catch {
        // Fallback
      }
    }
    setTxType(type);
    intentRef.current = null;
    setTxSearchQuery('');

    if (type === 'SELL') {
      if (ownedInstruments.length > 0) {
        const first = ownedInstruments[0];
        setSelectedInstrument(first);
        setPriceInput(first.hasPrice && first.price !== null ? formatTradePrice(first.price, first.market) : '');
        setQuantityInput(String(first.ownedQuantity));
      } else {
        setSelectedInstrument(null);
        setPriceInput('');
        setQuantityInput('0');
      }
    } else if (type === 'BUY') {
      setQuantityInput('100');
      loadCatalog(txCategory, '');
    }
  };

  const handleSelectCategory = (cat: ExtendedMarketType) => {
    if (Platform.OS !== 'web') {
      try {
        Haptics.selectionAsync();
      } catch {
        // Fallback
      }
    }
    setTxCategory(cat);
  };

  const handleSelectInstrument = (inst: InstrumentWithPrice) => {
    if (Platform.OS !== 'web') {
      try {
        Haptics.selectionAsync();
      } catch {
        // Fallback
      }
    }
    setSelectedInstrument(inst);
    setPriceInput(inst.hasPrice && inst.price !== null ? formatTradePrice(inst.price, inst.market) : '');

    if (txType === 'SELL') {
      const owned = ownedInstruments.find((o) => o.id === inst.id);
      setQuantityInput(owned ? String(owned.ownedQuantity) : '0');
    } else {
      setQuantityInput('100');
    }
    intentRef.current = null;
  };

  const handleQuickPercentage = (pct: number) => {
    if (Platform.OS !== 'web') {
      try {
        Haptics.selectionAsync();
      } catch {
        // Fallback
      }
    }
    if (maxOwnedQuantity <= 0) return;
    const computedQty = pct === 100 ? maxOwnedQuantity : Number(((maxOwnedQuantity * pct) / 100).toFixed(12));
    setQuantityInput(String(computedQty));
    intentRef.current = null;
  };

  return {
    txType, txCategory, txSearchQuery, setTxSearchQuery,
    selectedInstrument, catalogInstruments, hasMoreCatalog,
    isLoadingCatalog, isLoadingMoreCatalog, catalogError,
    quantityInput, setQuantityInput, priceInput, setPriceInput,
    ownedInstruments, filteredOwnedInstruments, maxOwnedQuantity,
    loadCatalog, handleLoadMoreCatalog, handleSelectTxType,
    handleSelectCategory, handleSelectInstrument, handleQuickPercentage,
  };
}
