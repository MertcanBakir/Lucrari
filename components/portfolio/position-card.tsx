/**
 * Position Card Component
 * 
 * Renders a single portfolio asset card with symbol, market tag,
 * company name, quantity, cost basis, total market value, and dynamic PnL.
 * 
 * STRICT COMPLIANCE:
 * - NO hardcoded USD/TRY rate.
 * - Missing price displayed explicitly as '—'.
 * - Missing FX rate leaves monetary conversion as '—' (never disguises missing rate as 0 ₺ / $0).
 * - Stale price indicator badge.
 */

import React, { memo } from 'react';
import { Text } from '@/components/ui/app-text';
import { TouchFeedback as TouchableOpacity } from '@/components/ui/touch-feedback';
import { StyleSheet, View } from 'react-native';
import { haptics as Haptics } from '@/services/feedback/haptics';
import { Colors, Type, Radius } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { formatPercentage } from '@/utils/financial-formatters';
import {
  computePositionMetrics,
  type CurrencyMode,
  type PnlMode,
} from '@/utils/financial-math';
import type { PortfolioPosition } from '@/types/database';

export interface PositionCardProps {
  position: PortfolioPosition;
  pnlMode: PnlMode;
  currencyMode: CurrencyMode;
  usdTryRate: number | null;
  onPress: (position: PortfolioPosition) => void;
}

function PositionCardComponent({
  position,
  pnlMode,
  currencyMode,
  usdTryRate,
  onPress,
}: PositionCardProps) {
  const colorScheme = useColorScheme();
  const isDark = colorScheme === 'dark';
  const theme = Colors[isDark ? 'dark' : 'light'];

  const metrics = computePositionMetrics(position, pnlMode, currencyMode, usdTryRate);
  const marketValueDisplay = metrics.marketValueDisplay;
  const activePnlAmountDisplay = metrics.activePnlAmountDisplay;
  const unitCostDisplay = metrics.unitCostDisplay;

  const handlePress = async () => {
    void Haptics.play('open');
    onPress(position);
  };

  return (
    <TouchableOpacity card
      style={[
        styles.holdingCard,
        { backgroundColor: theme.surface, borderColor: theme.border },
      ]}
      onPress={handlePress}
      activeOpacity={0.7}
    >
      {/* Left: Symbol, Badge, Company Name */}
      <View style={styles.holdingLeft}>
        <View style={styles.symbolRow}>
          <Text style={[styles.symbolText, { color: theme.text }]}>
            {position.symbol}
          </Text>
          <View
            style={[
              styles.marketTagBadge,
              { backgroundColor: theme.surfaceHighlight, borderColor: theme.borderSubtle },
            ]}
          >
            <Text style={[styles.marketTagText, { color: theme.tint }]}>
              {position.market}
            </Text>
          </View>
          {metrics.isStale && (
            <View style={[styles.staleBadge, { backgroundColor: 'rgba(208, 165, 103, 0.15)' }]}>
              <Text style={[styles.staleBadgeText, { color: theme.warning }]}>Eski Fiyat</Text>
            </View>
          )}
        </View>
        <Text
          style={[styles.companyNameText, { color: theme.textSecondary }]}
          numberOfLines={1}
        >
          {position.company_name}
        </Text>
        <Text style={[styles.quantityCostText, { color: theme.textMuted }]}>
          {position.quantity} Adet • Maliyet: {unitCostDisplay}
        </Text>
      </View>

      {/* Right: Total Value, PnL (Dynamic to pnlMode) */}
      <View style={styles.holdingRight}>
        <Text style={[styles.positionValueText, { color: theme.text }]}>
          {marketValueDisplay}
        </Text>
        {metrics.hasMarketPrice && metrics.activePnlPercent !== null ? (
          <View style={styles.pnlStatusRow}>
            <Text
              style={[
                styles.positionPnlText,
                { color: metrics.isPositive ? theme.positive : theme.negative },
              ]}
            >
              {metrics.isPositive ? '+' : ''}
              {formatPercentage(metrics.activePnlPercent)}
            </Text>
            {activePnlAmountDisplay !== '—' && (
              <View
                style={[
                  styles.dailyChangePill,
                  { backgroundColor: metrics.isPositive ? theme.positiveBg : theme.negativeBg },
                ]}
              >
                <Text
                  style={[
                    styles.dailyChangeText,
                    { color: metrics.isPositive ? theme.positive : theme.negative },
                  ]}
                >
                  {activePnlAmountDisplay}
                </Text>
              </View>
            )}
          </View>
        ) : (
          <View style={[styles.noPriceBadge, { backgroundColor: theme.surfaceHighlight }]}>
            <Text style={[styles.noPriceBadgeText, { color: theme.textMuted }]}>
              {!metrics.hasMarketPrice ? 'Fiyat Alınamadı' : pnlMode === 'DAILY' ? 'Günlük veri alınamadı' : 'Kâr / zarar hesaplanamadı'}
            </Text>
          </View>
        )}
      </View>
    </TouchableOpacity>
  );
}

export const PositionCard = memo(PositionCardComponent);

const styles = StyleSheet.create({
  holdingCard: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 14,
    borderRadius: Radius.card,
    borderWidth: 1,
    marginBottom: 8,
  },
  holdingLeft: {
    flex: 1,
    marginRight: 12,
  },
  symbolRow: {
    flexWrap: 'wrap',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 2,
  },
  symbolText: {
    ...Type.symbol,
    letterSpacing: -0.2,
  },
  marketTagBadge: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
    borderWidth: 1,
  },
  marketTagText: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  staleBadge: {
    paddingHorizontal: 5,
    paddingVertical: 2,
    borderRadius: 5,
  },
  staleBadgeText: {
    fontSize: 11,
    fontWeight: '700',
  },
  companyNameText: {
    fontSize: 12,
    fontWeight: '500',
    marginBottom: 4,
  },
  quantityCostText: {
    ...Type.digits,
    fontSize: 11,
    fontWeight: '500',
  },
  holdingRight: {
    maxWidth: '55%',
    alignItems: 'flex-end',
    gap: 3,
  },
  positionValueText: {
    ...Type.symbol, ...Type.digits, textAlign: 'right',
  },
  pnlStatusRow: {
    flexWrap: 'wrap', justifyContent: 'flex-end',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  positionPnlText: {
    ...Type.digits,
    fontSize: 12,
    fontWeight: '700',
  },
  dailyChangePill: {
    paddingHorizontal: 5,
    paddingVertical: 2,
    borderRadius: 6,
  },
  dailyChangeText: {
    ...Type.digits,
    fontSize: 12,
    fontWeight: '800',
  },
  noPriceBadge: {
    paddingHorizontal: 6,
    paddingVertical: 3,
    borderRadius: 6,
  },
  noPriceBadgeText: {
    fontSize: 11,
    fontWeight: '600',
  },
});
