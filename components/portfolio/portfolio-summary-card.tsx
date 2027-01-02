import { AnimatedTotal } from '@/components/feedback/value-motion';
import { MotionView } from '@/components/feedback/motion-view';
/** Holdings value and optional manual cash, with separate open and realized P/L. */

import React from 'react';
import { Text } from '@/components/ui/app-text';
import { TouchFeedback as TouchableOpacity } from '@/components/ui/touch-feedback';
import { StyleSheet, View } from 'react-native';
import { IconSymbol } from '@/components/ui/icon-symbol';
import { CardDepth, Colors, Type, Radius, Spacing, touchSize } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { formatCurrency, formatPercentage } from '@/utils/financial-formatters';
import {
  formatPortfolioValue,
  type CurrencyMode,
  type PnlMode,
  type PortfolioStats,
} from '@/utils/financial-math';

export interface PortfolioSummaryCardProps {
  stats: PortfolioStats;
  currencyMode: CurrencyMode;
  pnlMode: PnlMode;
  usdTryRate: number | null;
  onTogglePnlMode: () => void;
  onToggleCurrency: () => void;
  onOpenChart: () => void;
  onEditCash?: () => void;
}

export function PortfolioSummaryCard({
  stats,
  currencyMode,
  pnlMode,
  usdTryRate,
  onTogglePnlMode,
  onToggleCurrency,
  onOpenChart,
  onEditCash,
}: PortfolioSummaryCardProps) {
  const colorScheme = useColorScheme();
  const isDark = colorScheme === 'dark';
  const theme = Colors[isDark ? 'dark' : 'light'];

  const isDaily = pnlMode === 'DAILY';
  const activeAmount = isDaily
    ? stats.dailyPnlTry
    : currencyMode === 'TRY'
      ? stats.unrealizedPnlTry
      : stats.unrealizedPnlUsd;
  const activePct = isDaily
    ? stats.dailyPnlPct
    : currencyMode === 'TRY'
      ? stats.totalPnlPct
      : stats.totalPnlPctUsd;
  const hasPnl = activeAmount !== null && activePct !== null;
  const isPositive = (activeAmount ?? 0) >= 0;
  const activeAmountDisplay = isDaily
    ? formatPortfolioValue(activeAmount, currencyMode, usdTryRate)
    : activeAmount !== null
      ? formatCurrency(activeAmount, currencyMode)
      : '—';
  const realizedAmount = currencyMode === 'TRY' ? stats.totalRealizedPnlTry : stats.totalRealizedPnlUsd;
  const realizedDisplay = realizedAmount !== null ? formatCurrency(realizedAmount, currencyMode) : '—';

  // Portfolio total value
  const totalValue =
    stats.totalPortfolioValueTry !== null
      ? stats.totalPortfolioValueTry
      : stats.knownPortfolioValueTry;
  const positionsValue =
    stats.positionsMarketValueTry !== null
      ? stats.positionsMarketValueTry
      : stats.knownPositionsMarketValueTry;
  const isPartial = !stats.isValuationComplete;

  return (
    <View style={[styles.wealthCard, { backgroundColor: theme.surface, borderColor: theme.border }, CardDepth[isDark ? 'dark' : 'light'].raised]}>
      {/* Top Header Row */}
      <View style={styles.wealthTopRow}>
        <View style={styles.wealthLabelRow}>
          <Text style={[styles.wealthLabel, { color: theme.textSecondary }]}>
            Toplam Portföy Değeri
          </Text>
          {isPartial && (
            <View style={[styles.partialBadge, { backgroundColor: 'rgba(208, 165, 103, 0.15)' }]}>
              <Text style={[styles.partialBadgeText, { color: theme.warning }]}>Kısmi</Text>
            </View>
          )}
        </View>

        {/* Performance Chart Icon Button */}
        <TouchableOpacity
          style={[
            styles.chartIconButton,
            { backgroundColor: theme.surfaceElevated, borderColor: theme.tintBorder },
          ]}
          accessibilityRole="button"
          accessibilityLabel="Portföy grafiğini aç"
          onPress={onOpenChart}
          activeOpacity={0.7}
        >
          <IconSymbol size={20} name="chart.line.uptrend.xyaxis" color={theme.tint} />
        </TouchableOpacity>
      </View>

      {/* Big Portfolio Total Value — Tapping toggles TRY / USD */}
      <TouchableOpacity accessibilityRole="button" accessibilityHint="Para birimini değiştirir" onPress={onToggleCurrency} activeOpacity={0.7}>
        <MotionView motionKey={currencyMode} rise>
          <AnimatedTotal key={isPartial ? 'partial' : 'complete'} value={totalValue} mode={currencyMode} rate={usdTryRate}
            adjustsFontSizeToFit minimumFontScale={0.65} numberOfLines={1} style={[styles.wealthValue, { color: theme.text }]} />
        </MotionView>
      </TouchableOpacity>

      {/* Interactive PnL Box: Default Daily PnL, Tapping toggles Total PnL */}
      <TouchableOpacity
        style={[
          styles.pnlInteractiveBox,
          { backgroundColor: theme.surfaceElevated, borderColor: theme.borderSubtle },
        ]}
        accessibilityRole="button"
        card
        accessibilityHint={isDaily ? 'Açık pozisyon kâr ve zararını gösterir' : 'Günlük değişimi gösterir'}
        onPress={onTogglePnlMode}
        activeOpacity={0.7}
      >
        <MotionView motionKey={String(isDaily) + activeAmountDisplay} style={styles.pnlBoxLeft}>
          <Text style={[styles.pnlBoxLabel, { color: theme.textSecondary }]}>
            {isDaily ? 'Günlük Değişim' : 'Açık Pozisyon Kâr / Zarar'}
          </Text>
          <Text
            style={[
              styles.pnlBoxValue,
              { color: hasPnl ? (isPositive ? theme.positive : theme.negative) : theme.textMuted },
            ]}
          >
            {hasPnl ? `${isPositive ? '+' : ''}${activeAmountDisplay}` : '—'}
          </Text>
        </MotionView>

        <MotionView motionKey={activePct ?? undefined} style={styles.pnlBoxRight}>
          {hasPnl && activePct !== null ? (
            <View
              style={[
                styles.pnlBadge,
                { backgroundColor: isPositive ? theme.positiveBg : theme.negativeBg },
              ]}
            >
              <Text
                style={[
                  styles.pnlBadgeText,
                  { color: isPositive ? theme.positive : theme.negative },
                ]}
              >
                {formatPercentage(activePct)}
              </Text>
            </View>
          ) : (
            <View style={[styles.pnlBadge, { backgroundColor: theme.surfaceHighlight }]}>
              <Text style={[styles.pnlBadgeText, { color: theme.textMuted }]}>—</Text>
            </View>
          )}

          <View style={[styles.pnlModePill, { backgroundColor: theme.surfaceHighlight }]}>
            <IconSymbol name="arrow.left.arrow.right" size={14} color={theme.tint} />
            <Text style={[styles.pnlModePillText, { color: theme.tint }]}>
              {isDaily ? 'Bugün' : 'Açık Pozisyonlar'}
            </Text>
          </View>
        </MotionView>
      </TouchableOpacity>

      {/* Sub-breakdown Row: Pozisyonlar + Kullanılabilir Nakit */}
      <View style={styles.breakdownRow}>
        <View style={styles.breakdownItem}>
          <Text style={[styles.breakdownLabel, { color: theme.textSecondary }]}>Pozisyonlar:</Text>
          <Text style={[styles.breakdownValue, { color: theme.text }]}>
            {formatPortfolioValue(positionsValue, currencyMode, usdTryRate)}
          </Text>
        </View>


        <View style={styles.breakdownItem}>
          <Text style={[styles.breakdownLabel, { color: theme.textSecondary }]}>Nakit:</Text>
          <TouchableOpacity style={styles.editCash} accessibilityRole="button" onPress={onEditCash} activeOpacity={0.7} accessibilityLabel="Nakit tutarını düzenle">
            <Text style={[styles.breakdownValue, { color: theme.tint }]}>
              {formatPortfolioValue(stats.cashValueTry, currencyMode, usdTryRate)}
            </Text>
            <IconSymbol name="pencil" size={16} color={theme.tint} />
          </TouchableOpacity>
        </View>
      </View>

      <View style={styles.breakdownRow}>
        <Text style={[styles.breakdownLabel, { color: theme.textSecondary }]}>Satışlardan Kâr / Zarar:</Text>
        <Text style={[styles.breakdownValue, { color: theme.text }]}>{realizedDisplay}</Text>
      </View>

      {/* Valuation Warning Notification */}
      {stats.valuationWarning && (
        <View style={[styles.valuationWarningRow, { backgroundColor: 'rgba(208, 165, 103, 0.08)' }]}>
          <IconSymbol size={13} name="exclamationmark.triangle.fill" color={theme.warning} />
          <Text style={[styles.valuationWarningText, { color: theme.warning }]}>
            {stats.valuationWarning}
          </Text>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wealthCard: {
    borderRadius: Radius.summary,
    padding: Spacing.card,
    borderWidth: 1,
    marginBottom: 14,
  },
  wealthTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 4,
  },
  wealthLabelRow: {
    flex: 1, flexWrap: 'wrap',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  wealthLabel: {
    fontSize: 13,
    fontWeight: '600',
  },
  partialBadge: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 5,
  },
  partialBadgeText: {
    fontSize: 12,
    fontWeight: '800',
  },
  chartIconButton: {
    width: touchSize,
    height: touchSize,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  wealthValue: {
    ...Type.digits, fontSize: 34,
    fontWeight: '700',
    letterSpacing: -1,
    marginVertical: 4,
  },
  editCash: { maxWidth: '100%', flexDirection: 'row', alignItems: 'center', gap: Spacing.icon, minHeight: touchSize },
  breakdownRow: {
    flexWrap: 'wrap', justifyContent: 'space-between',
    flexDirection: 'row',
    alignItems: 'center',
    marginVertical: 6,
    gap: 12,
  },
  breakdownItem: {
    flexGrow: 1, flexBasis: 124, flexShrink: 1, alignItems: 'flex-start',
    gap: 6,
  },
  breakdownLabel: {
    fontSize: 13,
    fontWeight: '600',
  },
  breakdownValue: {
    ...Type.digits, flexShrink: 1, fontSize: 14,
    fontWeight: '700',
  },
  pnlInteractiveBox: {
    flexWrap: 'wrap', gap: Spacing.small, marginBottom: Spacing.group,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderRadius: 14,
    padding: 12,
    marginTop: 6,
    borderWidth: 1,
  },
  pnlBoxLeft: {
    flexShrink: 1,
    gap: 2,
  },
  pnlBoxLabel: {
    fontSize: 13,
    fontWeight: '600',
  },
  pnlBoxValue: {
    ...Type.digits,
    fontSize: 16,
    fontWeight: '800',
    letterSpacing: -0.2,
  },
  pnlBoxRight: {
    alignItems: 'flex-end',
    gap: 6,
  },
  pnlBadge: {
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 8,
  },
  pnlBadgeText: {
    ...Type.digits,
    fontSize: 12,
    fontWeight: '800',
  },
  pnlModePill: {
    flexDirection: 'row', alignItems: 'center', gap: Spacing.icon,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
  },
  pnlModePillText: {
    fontSize: 12,
    fontWeight: '700',
  },
  valuationWarningRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    padding: 8,
    borderRadius: 8,
    marginTop: 8,
  },
  valuationWarningText: {
    fontSize: 13,
    fontWeight: '600',
    flex: 1,
  },
});
