import React from 'react';
import { Text } from '@/components/ui/app-text';
import { StyleSheet, View } from 'react-native';
import { LoadingSkeleton } from '@/components/feedback/loading-skeleton';
import { PortfolioHeader } from '@/components/portfolio/portfolio-header';
import { PortfolioSummaryCard } from '@/components/portfolio/portfolio-summary-card';
import { PortfolioAllocationCard } from '@/components/portfolio/portfolio-allocation-card';
import { MarketFilterChips } from '@/components/portfolio/market-filter-chips';
import { StaleDataBanner } from '@/components/portfolio/stale-data-banner';
import { PortfolioErrorView } from '@/components/portfolio/portfolio-error-view';
import { Colors } from '@/constants/theme';
import type { AllocationItem, PortfolioStats } from '@/hooks/use-portfolio';
import type { CurrencyMode, PnlMode } from '@/utils/financial-math';
import type { ExtendedMarketType } from '@/types/database';

interface PortfolioListHeaderProps {
  colorScheme: 'dark' | 'light';
  isStale: boolean;
  isRefreshing: boolean;
  isLoading: boolean;
  isInitialLoading: boolean;
  isInitialError: boolean;
  isReady: boolean;
  error: string | null;
  portfolioName?: string;
  stats: PortfolioStats;
  allocationItems: AllocationItem[];
  currencyMode: CurrencyMode;
  pnlMode: PnlMode;
  usdTryRate: number | null;
  activeMarket: ExtendedMarketType;
  positionCount: number;
  onRefresh: () => void;
  onToggleCurrency: () => void;
  onTogglePnlMode: () => void;
  onAddTransaction: () => void;
  onOpenChart: () => void;
  onEditCash: () => void;
  onSelectMarket: (market: ExtendedMarketType) => void;
}

export function PortfolioListHeader({
  colorScheme, isStale, isRefreshing, isLoading, isInitialLoading, isInitialError,
  isReady, error, portfolioName, stats, allocationItems, currencyMode, pnlMode,
  usdTryRate, activeMarket, positionCount, onRefresh, onToggleCurrency,
  onTogglePnlMode, onAddTransaction, onOpenChart, onEditCash, onSelectMarket,
}: PortfolioListHeaderProps) {
  const theme = Colors[colorScheme];

  return (
    <View>
      {isStale && <StaleDataBanner onRefresh={onRefresh} isRefreshing={isRefreshing} />}

      <PortfolioHeader
        portfolioName={portfolioName}
        currencyMode={currencyMode}
        onToggleCurrency={onToggleCurrency}
        onAddTransaction={onAddTransaction}
        disabled={!isReady}
      />

      {isInitialLoading && <LoadingSkeleton variant="portfolio" label="Portföy verileri yükleniyor..." />}

      {isInitialError && (
        <PortfolioErrorView error={error} onRetry={onRefresh} isLoading={isRefreshing || isLoading} />
      )}

      {!isInitialError && !isInitialLoading && (
        <>
          <PortfolioSummaryCard
            stats={stats}
            currencyMode={currencyMode}
            pnlMode={pnlMode}
            usdTryRate={usdTryRate}
            onTogglePnlMode={onTogglePnlMode}
            onToggleCurrency={onToggleCurrency}
            onOpenChart={onOpenChart}
            onEditCash={onEditCash}
          />

          <PortfolioAllocationCard
            allocationItems={allocationItems}
            currencyMode={currencyMode}
            usdTryRate={usdTryRate}
          />

          <MarketFilterChips activeMarket={activeMarket} onSelectMarket={onSelectMarket} />

          <View style={styles.holdingsHeaderRow}>
            <Text style={[styles.holdingsSectionTitle, { color: theme.textSecondary }]}>
              POZİSYONLAR ({positionCount})
            </Text>
            <View style={[styles.holdingsHeaderBadge, { backgroundColor: theme.surfaceHighlight, borderColor: theme.borderSubtle }]}>
              <Text style={[styles.holdingsHeaderCurrencyHint, { color: theme.textSecondary }]}>
                {pnlMode === 'DAILY' ? 'Günlük Değişim' : 'Açık K/Z'} • {currencyMode}
              </Text>
            </View>
          </View>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  holdingsHeaderRow: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    marginBottom: 10, paddingHorizontal: 2,
  },
  holdingsSectionTitle: { fontSize: 12, fontWeight: '800', letterSpacing: 0.4 },
  holdingsHeaderBadge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8, borderWidth: 1 },
  holdingsHeaderCurrencyHint: { fontSize: 11, fontWeight: '600' },
});
