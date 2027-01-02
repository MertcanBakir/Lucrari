import { DragSheet } from '@/components/ui/drag-sheet';
import { useReducedMotion } from '@/hooks/use-reduced-motion';
/**
 * Position Detail Modal Component (Modal 5)
 * 
 * Deep inspection of a chosen portfolio holding with full financial breakdown
 * (Quantity, Valuation, Average Cost, Market Price, Daily Change, Unrealized PnL, Realized PnL)
 * and direct quick Alış/Satış action triggers.
 * 
 * STRICT COMPLIANCE:
 * - NO hardcoded reference FX rate.
 * - Missing market price displayed as '—'.
 * - Stale price indicators.
 */

import React from 'react';
import { Text } from '@/components/ui/app-text';
import {
  StyleSheet,
  View,
  Modal,
  TouchableOpacity,
  ScrollView,
  TouchableWithoutFeedback,
} from 'react-native';
import { IconSymbol } from '@/components/ui/icon-symbol';
import { Colors, Radius, touchSize } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { formatCurrency, formatPercentage } from '@/utils/financial-formatters';
import {
  computePositionMetrics,
  convertPositionMonetaryValue,
  type CurrencyMode,
} from '@/utils/financial-math';
import type { PortfolioPosition } from '@/types/database';

export interface PositionDetailModalProps {
  visible: boolean;
  position: PortfolioPosition | null;
  currencyMode: CurrencyMode;
  usdTryRate: number | null;
  isFxRateStale?: boolean;
  onClose: () => void;
  onTrade: (action: 'BUY' | 'SELL') => void;
}

export function PositionDetailModal({
  visible,
  position,
  currencyMode,
  usdTryRate,
  isFxRateStale = false,
  onClose,
  onTrade,
}: PositionDetailModalProps) {
  const reducedMotion = useReducedMotion();
  const colorScheme = useColorScheme();
  const isDark = colorScheme === 'dark';
  const theme = Colors[isDark ? 'dark' : 'light'];

  if (!position) return null;

  const isStale = Boolean(position.price_is_stale);

  const metrics = computePositionMetrics(position, 'TOTAL', currencyMode, usdTryRate);
  const hasPrice = metrics.hasMarketPrice;
  const latestPrice = metrics.latestPrice;
  const posValDisplay = metrics.marketValueDisplay;
  const unitCostDisplay = metrics.unitCostDisplay;

  // Unrealized PnL in selected display currency
  const totalPnlAmount = metrics.unrealizedPnlInCurrency;
  const totalPnlPct = metrics.unrealizedPnlPctInCurrency;
  const isTotalPos = totalPnlAmount !== null ? totalPnlAmount >= 0 : true;

  // Realized PnL in selected display currency
  const realizedPnl = metrics.realizedPnlInCurrency;

  const dailyPct = metrics.dailyChangePercent;
  const dailyPnlInCurrency = convertPositionMonetaryValue(
    metrics.dailyPnlNative, position.currency, currencyMode, usdTryRate
  );
  const dailySignValue = dailyPnlInCurrency ?? dailyPct;
  const isDailyPos = dailySignValue === null || dailySignValue >= 0;
  const dailyPercentText = dailyPct === null ? null : `${dailyPct >= 0 ? '+' : ''}${formatPercentage(dailyPct)}`;
  const dailyAmountText = dailyPnlInCurrency === null ? null : `${dailyPnlInCurrency >= 0 ? '+' : ''}${formatCurrency(dailyPnlInCurrency, currencyMode)}`;
  const dailyDisplay = dailyPercentText && dailyAmountText ? `${dailyPercentText} (${dailyAmountText})` : dailyPercentText ?? dailyAmountText ?? '—';

  return (
    <Modal visible={visible} transparent animationType={reducedMotion ? 'none' : 'fade'} onRequestClose={onClose}>
      <View style={styles.modalOverlay}>
        <TouchableWithoutFeedback onPress={onClose}>
          <View style={styles.modalBackdropDismiss} />
        </TouchableWithoutFeedback>

        <DragSheet onDismiss={onClose}
          style={[
            styles.modalContentCard,
            { backgroundColor: theme.surface, borderColor: theme.tintBorder },
          ]}
        >
          <ScrollView
            showsVerticalScrollIndicator={false}
            bounces={false}
            contentContainerStyle={styles.modalScrollableInner}
          >
            {isFxRateStale && <Text style={{ color: theme.warning, fontSize: 12 }}>USD/TRY kuru güncel olmayabilir.</Text>}
            <View style={styles.modalHeaderRow}>
              <View>
                <View style={styles.symbolRow}>
                  <Text style={[styles.modalSymbol, { color: theme.text }]}>
                    {position.symbol}
                  </Text>
                  <View style={[styles.marketTagBadge, { backgroundColor: theme.tintMuted }]}>
                    <Text style={[styles.marketTagText, { color: theme.tint }]}>
                      {position.market}
                    </Text>
                  </View>
                  {isStale && (
                    <View style={[styles.staleBadge, { backgroundColor: 'rgba(208, 165, 103, 0.15)' }]}>
                      <Text style={[styles.staleBadgeText, { color: theme.warning }]}>Eski Fiyat</Text>
                    </View>
                  )}
                </View>
                <Text style={[styles.modalCompanyName, { color: theme.textSecondary }]}>
                  {position.company_name}
                </Text>
              </View>

              <TouchableOpacity
                accessibilityRole="button" accessibilityLabel="Kapat" style={[styles.modalCloseBtn, { backgroundColor: theme.surfaceHighlight }]}
                onPress={onClose}
                activeOpacity={0.7}
              >
                <IconSymbol size={16} name="xmark" color={theme.textSecondary} />
              </TouchableOpacity>
            </View>

            {/* Comprehensive Detail Grid */}
            <View
              style={[
                styles.modalDetailGrid,
                { backgroundColor: theme.surfaceElevated, borderColor: theme.borderSubtle },
              ]}
            >
              {/* Row 1: Miktar & Toplam Piyasa Değeri */}
              <View style={styles.detailGridRow}>
                <View style={styles.detailGridCol}>
                  <Text style={[styles.detailGridLabel, { color: theme.textSecondary }]}>
                    Toplam Miktar
                  </Text>
                  <Text style={[styles.detailGridVal, { color: theme.text }]}>
                    {position.quantity} Adet
                  </Text>
                </View>
                <View style={styles.detailGridCol}>
                  <Text style={[styles.detailGridLabel, { color: theme.textSecondary }]}>
                    Piyasa Değeri
                  </Text>
                  <Text style={[styles.detailGridVal, { color: theme.text }]}>
                    {posValDisplay}
                  </Text>
                </View>
              </View>

              <View style={[styles.gridDivider, { backgroundColor: theme.borderSubtle }]} />

              {/* Row 2: Ortalama Maliyet & Güncel Fiyat */}
              <View style={styles.detailGridRow}>
                <View style={styles.detailGridCol}>
                  <Text style={[styles.detailGridLabel, { color: theme.textSecondary }]}>
                    Ortalama Maliyet
                  </Text>
                  <Text style={[styles.detailGridVal, { color: theme.text }]}>
                    {unitCostDisplay}
                  </Text>
                </View>
                <View style={styles.detailGridCol}>
                  <Text style={[styles.detailGridLabel, { color: theme.textSecondary }]}>
                    Güncel Fiyat
                  </Text>
                  <Text style={[styles.detailGridVal, { color: theme.text }]}>
                    {hasPrice && latestPrice !== null
                      ? formatCurrency(latestPrice, position.currency)
                      : '— (Alınamadı)'}
                  </Text>
                </View>
              </View>

              <View style={[styles.gridDivider, { backgroundColor: theme.borderSubtle }]} />

              {/* Row 3: Günlük Değişim & Toplam K/Z */}
              <View style={styles.detailGridRow}>
                <View style={styles.detailGridCol}>
                  <Text style={[styles.detailGridLabel, { color: theme.textSecondary }]}>
                    Günlük Değişim
                  </Text>
                  <Text
                    style={[
                      styles.detailGridVal,
                      { color: isDailyPos ? theme.positive : theme.negative },
                    ]}
                  >
                    {dailyDisplay}
                  </Text>
                </View>
                <View style={styles.detailGridCol}>
                  <Text style={[styles.detailGridLabel, { color: theme.textSecondary }]}>
                    Açık Pozisyon Kâr / Zarar
                  </Text>
                  <Text
                    style={[
                      styles.detailGridVal,
                      { color: isTotalPos ? theme.positive : theme.negative },
                    ]}
                  >
                    {totalPnlPct !== null && totalPnlAmount !== null ? (
                      `${isTotalPos ? '+' : ''}${formatPercentage(totalPnlPct)} (${isTotalPos ? '+' : ''}${formatCurrency(totalPnlAmount, currencyMode)})`
                    ) : (
                      '—'
                    )}
                  </Text>
                </View>
              </View>

              {/* Optional Row 4: Satışlardan Kâr / Zarar */}
              {(realizedPnl === null || realizedPnl !== 0) && (
                <>
                  <View style={[styles.gridDivider, { backgroundColor: theme.borderSubtle }]} />
                  <View style={styles.detailGridRow}>
                    <View style={styles.detailGridCol}>
                      <Text style={[styles.detailGridLabel, { color: theme.textSecondary }]}>
                        Satışlardan Kâr / Zarar
                      </Text>
                      <Text
                        style={[
                          styles.detailGridVal,
                          { color: realizedPnl === null ? theme.textMuted : realizedPnl >= 0 ? theme.positive : theme.negative },
                        ]}
                      >
                        {realizedPnl === null
                          ? '—'
                          : `${realizedPnl >= 0 ? '+' : ''}${formatCurrency(realizedPnl, currencyMode)}`}
                      </Text>
                    </View>
                  </View>
                </>
              )}
            </View>

            {/* Dedicated Quick Action Buttons (Opens Direct Position Trade UI) */}
            <View style={styles.modalActionRow}>
              <TouchableOpacity
                style={[styles.modalActionBuyBtn, { backgroundColor: theme.positive }]}
                onPress={() => onTrade('BUY')}
                activeOpacity={0.8}
              >
                <Text style={[styles.modalActionBtnText, { color: theme.onAccent }]}>+ Alış Yap</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.modalActionSellBtn, { backgroundColor: theme.negative }]}
                onPress={() => onTrade('SELL')}
                activeOpacity={0.8}
              >
                <Text style={[styles.modalActionBtnText, { color: theme.onAccent }]}>- Satış Yap</Text>
              </TouchableOpacity>
            </View>
          </ScrollView>
        </DragSheet>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.65)',
    justifyContent: 'flex-end',
  },
  modalBackdropDismiss: {
    flex: 1,
  },
  modalContentCard: {
    borderTopLeftRadius: Radius.sheet,
    borderTopRightRadius: Radius.sheet,
    borderTopWidth: 1,
    borderLeftWidth: 1,
    borderRightWidth: 1,
    maxHeight: '88%',
    paddingBottom: 24,
  },
  modalScrollableInner: {
    padding: 20,
  },
  modalHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 16,
  },
  symbolRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 2,
  },
  modalSymbol: {
    fontSize: 22,
    fontWeight: '900',
    letterSpacing: -0.3,
  },
  marketTagBadge: {
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 6,
  },
  marketTagText: {
    fontSize: 10,
    fontWeight: '800',
  },
  staleBadge: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  staleBadgeText: {
    fontSize: 10,
    fontWeight: '700',
  },
  modalCompanyName: {
    fontSize: 13,
    fontWeight: '500',
    marginTop: 2,
  },
  modalCloseBtn: {
    width: touchSize,
    height: touchSize,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalDetailGrid: {
    borderRadius: 18,
    padding: 16,
    borderWidth: 1,
    marginBottom: 16,
    gap: 12,
  },
  detailGridRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  detailGridCol: {
    flex: 1,
  },
  detailGridLabel: {
    fontSize: 12,
    fontWeight: '600',
    marginBottom: 4,
  },
  detailGridVal: {
    fontVariant: ['tabular-nums'],
    fontSize: 14,
    fontWeight: '800',
  },
  gridDivider: {
    height: 1,
    width: '100%',
  },
  modalActionRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 4,
  },
  modalActionBuyBtn: {
    flex: 1,
    paddingVertical: 14,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalActionSellBtn: {
    flex: 1,
    paddingVertical: 14,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalActionBtnText: {
    fontSize: 15,
    fontWeight: '800',
  },
});
