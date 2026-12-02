import { useCallback, useEffect, useRef, useState } from 'react';
import { searchInstrumentsDetailed } from '@/services/portfolio/instrument-service';
import type { ExtendedMarketType } from '@/types/database';
import {
  createInitialSearchState,
  startSearchQueryOrCategory,
  startSearchLoadMore,
  applySearchSuccess,
  applySearchFailure,
  type WatchlistSearchState,
} from '@/utils/watchlist-search-controller';

const SEARCH_PAGE_SIZE = 20;

export function useWatchlistCatalogSearch(visible: boolean) {
  const [searchQuery, setSearchQuery] = useState('');
  const [activeCategory, setActiveCategory] = useState<ExtendedMarketType>('ALL');
  const [searchState, setSearchState] = useState<WatchlistSearchState>(() => createInitialSearchState('', 'ALL'));
  const searchStateRef = useRef(searchState);
  const lifecycleTokenRef = useRef(1);
  const activeRequestIdRef = useRef(0);
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Synchronously commits state to both Ref and React state
  const commitSearchState = useCallback((nextState: WatchlistSearchState) => {
    searchStateRef.current = nextState;
    setSearchState(nextState);
  }, []);

  // Modal close lifecycle reset: strictly increments monotonic lifecycle token
  const resetSearchLifecycle = useCallback(() => {
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    const nextLifecycle = ++lifecycleTokenRef.current;
    ++activeRequestIdRef.current;
    commitSearchState(createInitialSearchState('', 'ALL', nextLifecycle));
    setSearchQuery('');
    setActiveCategory('ALL');
  }, [commitSearchState]);

  useEffect(() => {
    if (!visible) resetSearchLifecycle();
  }, [visible, resetSearchLifecycle]);

  // Execute search function - Blocked load-more calls NEVER mutate tokens or state
  const runSearch = useCallback(async (query: string, market: ExtendedMarketType, isLoadMore = false) => {
    let lifecycleToken: number;
    let requestId: number;
    let targetOffset: number;

    if (isLoadMore) {
      // 1. Guard check BEFORE incrementing any token
      lifecycleToken = lifecycleTokenRef.current;
      const { canLoad, state: nextState, targetOffset: offset } =
        startSearchLoadMore(searchStateRef.current, lifecycleToken);
      if (!canLoad) return;

      // 2. Only increment requestId when request is genuinely dispatched
      requestId = ++activeRequestIdRef.current;
      targetOffset = offset;
      commitSearchState(nextState);
    } else {
      // Initial search or category change: advances lifecycle token and requestId
      lifecycleToken = ++lifecycleTokenRef.current;
      requestId = ++activeRequestIdRef.current;
      const { state: nextState, targetOffset: offset } =
        startSearchQueryOrCategory(searchStateRef.current, query, market, lifecycleToken);
      targetOffset = offset;
      commitSearchState(nextState);
    }

    try {
      const result = await searchInstrumentsDetailed(query, market, SEARCH_PAGE_SIZE, targetOffset);

      // Discard if lifecycle changed, a newer request started, or modal closed
      if (lifecycleTokenRef.current !== lifecycleToken || activeRequestIdRef.current !== requestId) return;

      if (result.error) {
        commitSearchState(applySearchFailure(searchStateRef.current, lifecycleToken, result.error || 'Arama başarısız'));
      } else {
        commitSearchState(applySearchSuccess(searchStateRef.current, lifecycleToken, targetOffset, result.items, result.hasMore));
      }
    } catch (err) {
      if (lifecycleTokenRef.current === lifecycleToken && activeRequestIdRef.current === requestId) {
        commitSearchState(applySearchFailure(
          searchStateRef.current,
          lifecycleToken,
          err instanceof Error ? err.message : 'Arama sırasında hata oluştu',
        ));
      }
    }
  }, [commitSearchState]);

  // Debounced search on query or category change
  useEffect(() => {
    if (!visible) return;
    if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
    debounceTimerRef.current = setTimeout(() => { void runSearch(searchQuery, activeCategory, false); }, 250);
    return () => {
      if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
    };
  }, [searchQuery, activeCategory, visible, runSearch]);

  const loadMore = useCallback(() => { void runSearch(searchQuery, activeCategory, true); }, [runSearch, searchQuery, activeCategory]);

  return { searchQuery, setSearchQuery, activeCategory, setActiveCategory, searchState,
    resetSearchLifecycle, runSearch, loadMore };
}
