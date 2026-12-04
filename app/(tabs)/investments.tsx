/** Investment tracking with moving average cost and optional manual cash. */

import React, { useState, useMemo, useCallback } from 'react';
import {
  StyleSheet,
  View,
  Text,
  FlatList,
  RefreshControl,
  Platform,
} from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { haptics as Haptics } from '@/services/feedback/haptics';
import { Colors } from '@/constants/theme';
import { useNetworkStatus } from '@/context/network-context';
import { formatDateTime } from '@/utils/financial-formatters';
import { useAuth } from '@/context/auth-context';
import { useAppTheme } from '@/context/theme-context';
import { IconSymbol } from '@/components/ui/icon-symbol';
import { usePortfolio } from '@/hooks/use-portfolio';
import { PortfolioActivityEntryCard } from '@/components/portfolio/portfolio-activity-entry-card';
import { PortfolioListHeader } from '@/components/portfolio/portfolio-list-header';
import { PositionCard } from '@/components/portfolio/position-card';
import { PositionDetailModal } from '@/components/portfolio/position-detail-modal';
import { PositionTradeModal } from '@/components/portfolio/position-trade-modal';
import { TransactionModal, type TxModeType } from '@/components/portfolio/transaction-modal';
import { CashBalanceModal } from '@/components/portfolio/cash-balance-modal';
import { type CurrencyMode, type PnlMode } from '@/utils/financial-math';
import { shouldRefreshOnFocus, FOCUS_REFETCH_STALE_TTL_MS } from '@/utils/focus-refresh';
import { resolvePortfolioViewState } from '@/utils/portfolio-view-state';
import type { ExtendedMarketType, PortfolioPosition, TransactionType } from '@/types/database';

export default function InvestmentsScreen() {
  const { userId } = useAuth();
  return <InvestmentsSessionScreen key={userId ?? 'signed-out'} />;
}

function InvestmentsSessionScreen() {
  const { isOffline } = useNetworkStatus();
  const router = useRouter();
  const { colorScheme } = useAppTheme();
  const isDark = colorScheme === 'dark';
  const theme = Colors[isDark ? 'dark' : 'light'];

  // Live Supabase Portfolio Hook
  const {
    portfolio,
    positions,
    stats,
    allocationItems,
    usdTryRate,
    cash,
    isLoading,
    isRefreshing,
    isStale,
    error,
    lastFetchedTimestamp,
    refreshPortfolio,
    updateCash,
    addTransaction,
  } = usePortfolio();

  // Currency Mode ('TRY' | 'USD') and PnL Mode ('DAILY' | 'TOTAL')
  const [currencyMode, setCurrencyMode] = useState<CurrencyMode>('TRY');
  const [pnlMode, setPnlMode] = useState<PnlMode>('DAILY');
  const [activeMarket, setActiveMarket] = useState<ExtendedMarketType>('ALL');

  // Modal States
  const [selectedPosition, setSelectedPosition] = useState<PortfolioPosition | null>(null);
  const [tradePosition, setTradePosition] = useState<PortfolioPosition | null>(null);
  const [tradeAction, setTradeAction] = useState<'BUY' | 'SELL'>('BUY');
  const [isTxModalVisible, setIsTxModalVisible] = useState<boolean>(false);
  const [txModalInitialType, setTxModalInitialType] = useState<TxModeType>('BUY');
  const [isCashModalVisible, setIsCashModalVisible] = useState<boolean>(false);

  // Smart Focus Refetch: Uses pure shouldRefreshOnFocus helper
  useFocusEffect(
    useCallback(() => {
      if (!isOffline &&
        shouldRefreshOnFocus({
          isLoading,
          isRefreshing,
          error,
          lastFetchedTimestamp,
          ttlMs: FOCUS_REFETCH_STALE_TTL_MS,
        })
      ) {
        refreshPortfolio();
      }
    }, [error, isLoading, isRefreshing, lastFetchedTimestamp, refreshPortfolio, isOffline])
  );

  // Filtered Positions based on Active Market Tab
  const filteredPositions = useMemo(() => {
    if (activeMarket === 'ALL') return positions;
    return positions.filter((p) => p.market === activeMarket);
  }, [positions, activeMarket]);

  // Actions
  const handleToggleCurrency = useCallback(async () => {
    if (Platform.OS !== 'web') {
      try {
        await Haptics.selectionAsync();
      } catch {
        // Fallback
      }
    }
    setCurrencyMode((prev) => (prev === 'TRY' ? 'USD' : 'TRY'));
  }, []);

  const handleTogglePnlMode = useCallback(async () => {
    if (Platform.OS !== 'web') {
      try {
        await Haptics.selectionAsync();
      } catch {
        // Fallback
      }
    }
    setPnlMode((prev) => (prev === 'DAILY' ? 'TOTAL' : 'DAILY'));
  }, []);

  const handleOpenTransactionModal = useCallback((type: TxModeType) => {
    if (isOffline) return;
    if (Platform.OS !== 'web') {
      try {
        Haptics.selectionAsync();
      } catch {
        // Fallback
      }
    }
    setTxModalInitialType(type);
    setIsTxModalVisible(true);
  }, [isOffline]);

  const handleOpenPositionDetails = useCallback((position: PortfolioPosition) => {
    setSelectedPosition(position);
  }, []);

  const handleOpenPositionTrade = useCallback(
    (action: 'BUY' | 'SELL') => {
      if (isOffline) return;
      if (Platform.OS !== 'web') {
        try {
          Haptics.selectionAsync();
        } catch {
          // Fallback
        }
      }
      setTradePosition(selectedPosition);
      setSelectedPosition(null);
      setTradeAction(action);
    },
    [selectedPosition, isOffline]
  );

  const handleOpenChart = useCallback(() => {
    if (Platform.OS !== 'web') {
      try {
        Haptics.selectionAsync();
      } catch {
        // Fallback
      }
    }
    router.push({ pathname: '/portfolio-chart', params: { currency: currencyMode, market: activeMarket } });
  }, [router, currencyMode, activeMarket]);

  const handleExecuteTransaction = useCallback(
    async (params: {
      instrumentId: string;
      transactionType: TransactionType;
      quantity: number;
      unitPrice: number;
      currency: 'TRY' | 'USD';
      transactionAt?: string;
      clientRequestId?: string;
      notes?: string | null;
    }) => {
      await addTransaction(params);
    },
    [addTransaction]
  );

  // Pure View State Resolution: differentiates initial load errors from stale cached data (even cash-only)
  const { isInitialLoading, isInitialError } = resolvePortfolioViewState({
    isLoading,
    isRefreshing,
    error,
    hasLoadedSuccessfully: lastFetchedTimestamp > 0,
  });
  const isReady = Boolean(portfolio && !isInitialLoading && !isInitialError);

  const renderListHeader = useCallback(() => (
    <PortfolioListHeader
      colorScheme={colorScheme}
      isStale={isStale}
      isRefreshing={isRefreshing}
      isLoading={isLoading}
      isInitialLoading={isInitialLoading}
      isInitialError={isInitialError}
      isReady={isReady}
      error={error}
      portfolioName={portfolio?.name}
      stats={stats}
      allocationItems={allocationItems}
      currencyMode={currencyMode}
      pnlMode={pnlMode}
      usdTryRate={usdTryRate}
      activeMarket={activeMarket}
      positionCount={filteredPositions.length}
      onRefresh={refreshPortfolio}
      onToggleCurrency={handleToggleCurrency}
      onTogglePnlMode={handleTogglePnlMode}
      onAddTransaction={() => handleOpenTransactionModal('BUY')}
      onOpenChart={handleOpenChart}
      onEditCash={() => { if (!isOffline) setIsCashModalVisible(true); }}
      onSelectMarket={setActiveMarket}
    />
  ), [
    colorScheme, isStale, isRefreshing, isLoading, isInitialLoading, isInitialError,
    isReady, error, portfolio?.name, stats, allocationItems, currencyMode, pnlMode,
    usdTryRate, activeMarket, filteredPositions.length, refreshPortfolio,
    handleToggleCurrency, handleTogglePnlMode, handleOpenTransactionModal, handleOpenChart, isOffline,
  ]);

  // List Empty Component
  const renderListEmpty = useCallback(() => {
    if (isInitialLoading || isInitialError) return null;


    return (
      <View style={[styles.emptyPositionsCard, { backgroundColor: theme.surface, borderColor: theme.border }]}>
        <View style={[styles.emptyIconBadge, { backgroundColor: theme.surfaceElevated }]}>
          <IconSymbol size={22} name="briefcase.fill" color={theme.tint} />
        </View>
        <Text style={[styles.emptyPositionsTitle, { color: theme.text }]}>
          Açık Pozisyon Bulunmuyor
        </Text>
        <Text style={[styles.emptyPositionsSubtitle, { color: theme.textSecondary }]}>
          İlk yatırımınızı kaydetmek için yukarıdaki &apos;İşlem Ekle&apos; butonunu kullanabilirsiniz.
        </Text>
      </View>
    );
  }, [isInitialLoading, isInitialError, theme]);

  // List Footer Component (Placed under positions / at the very bottom)
  const renderListFooter = useCallback(() => {
    if (isInitialLoading || isInitialError) return null;

    return (
      <View style={styles.footerContainer}>
        <PortfolioActivityEntryCard disabled={!isReady} />
      </View>
    );
  }, [isInitialLoading, isInitialError, isReady]);

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      {isOffline && <Text style={{ color: theme.text, padding: 12 }}>Çevrimdışı: Alış, satış ve nakit güncelleme için internet bağlantısı gerekli.{lastFetchedTimestamp > 0 ? ` Son güncelleme: ${formatDateTime(new Date(lastFetchedTimestamp))}` : ' Kayıtlı portföy verisi yok.'}</Text>}
      <FlatList
        data={!isInitialLoading && !isInitialError ? filteredPositions : []}
        keyExtractor={(item) => item.instrument_id}
        renderItem={({ item }) => (
          <PositionCard
            position={item}
            pnlMode={pnlMode}
            currencyMode={currencyMode}
            usdTryRate={usdTryRate}
            onPress={handleOpenPositionDetails}
          />
        )}
        ListHeaderComponent={renderListHeader}
        ListEmptyComponent={renderListEmpty}
        ListFooterComponent={renderListFooter}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={isRefreshing}
            onRefresh={refreshPortfolio}
            tintColor={theme.tint}
          />
        }
      />

      {/* Modal 5: Holding Detail Inspection Modal */}
      <PositionDetailModal
        visible={Boolean(selectedPosition)}
        position={selectedPosition}
        currencyMode={currencyMode}
        usdTryRate={usdTryRate}
        isFxRateStale={stats.isFxRateStale}
        onClose={() => setSelectedPosition(null)}
        onTrade={handleOpenPositionTrade}
      />

      {/* Modal 6: Fast Dedicated Position Trade Modal */}
      <PositionTradeModal
        visible={Boolean(tradePosition) && !isOffline}
        position={tradePosition}
        initialAction={tradeAction}
        isFxRateStale={stats.isFxRateStale}
        onClose={() => setTradePosition(null)}
        onSubmit={handleExecuteTransaction}
      />

      {/* Modal 1: General trade form */}
      <TransactionModal
        visible={isTxModalVisible && !isOffline}
        initialType={txModalInitialType}
        positions={positions}
        isFxRateStale={stats.isFxRateStale}
        onClose={() => setIsTxModalVisible(false)}
        onSubmitTransaction={handleExecuteTransaction}
      />

      {/* Optional cash editor */}
      <CashBalanceModal
        visible={isCashModalVisible && !isOffline}
        onClose={() => setIsCashModalVisible(false)}
        tryBalance={cash?.tryBalance ?? 0}
        usdBalance={cash?.usdBalance ?? 0}
        onSave={updateCash}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: 18,
    paddingTop: Platform.OS === 'ios' ? 56 : 36,
    paddingBottom: 100,
  },
  emptyPositionsCard: {
    borderRadius: 16,
    padding: 24,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginTop: 8,
  },
  emptyIconBadge: {
    width: 48,
    height: 48,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  emptyPositionsTitle: {
    fontSize: 15,
    fontWeight: '800',
    letterSpacing: -0.2,
  },
  emptyPositionsSubtitle: {
    fontSize: 12,
    fontWeight: '500',
    textAlign: 'center',
    lineHeight: 18,
    paddingHorizontal: 8,
  },
  footerContainer: {
    marginTop: 4,
    marginBottom: 8,
  },
});
