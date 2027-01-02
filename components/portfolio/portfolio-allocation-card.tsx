import Animated, { LinearTransition, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { MotionView } from '@/components/feedback/motion-view';
/**
 * Portfolio Allocation Card Component
 * 
 * Displays asset allocation breakdown with an interactive segmented progress bar,
 * clean borderless legend items with transparent backgrounds, and detailed valuation inspection.
 */

import React, { useState } from 'react';
import { Text } from '@/components/ui/app-text';
import { StyleSheet, View, TouchableOpacity } from 'react-native';
import { haptics as Haptics } from '@/services/feedback/haptics';
import { CardDepth, Colors } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { formatPortfolioValue, type CurrencyMode } from '@/utils/financial-math';
import type { AllocationItem, AllocationKey } from '@/hooks/use-portfolio';

const resize = LinearTransition.duration(260);
function AllocationBar({ children }: React.PropsWithChildren) {
  const progress = useSharedValue(0);
  React.useEffect(() => { progress.value = withTiming(1, { duration: 360 }); }, [progress]);
  const reveal = useAnimatedStyle(() => ({ transform: [{ scaleX: progress.value }] }));
  return <Animated.View style={[styles.allocationBarContainer, reveal]}>{children}</Animated.View>;
}

function Segment({ item, selected, muted, onPress }: {
  item: AllocationItem; selected: boolean; muted: boolean; onPress: () => void;
}) {
  const emphasis = useAnimatedStyle(() => ({
    opacity: withTiming(muted ? 0.35 : 1, { duration: 180 }),
    transform: [{ scaleY: withTiming(selected ? 1.3 : 1, { duration: 180 }) }],
  }));
  return (
    <Animated.View layout={resize} style={[{ flex: item.valueTry, height: '76%' }, emphasis]}>
      <TouchableOpacity onPress={onPress} accessibilityRole="button" accessibilityLabel={item.fullName}
        accessibilityState={{ selected }} style={[styles.allocationSegment, { backgroundColor: item.dotColor }]} />
    </Animated.View>
  );
}

export interface PortfolioAllocationCardProps {
  allocationItems: AllocationItem[];
  currencyMode: CurrencyMode;
  usdTryRate: number | null;
}

export function PortfolioAllocationCard({
  allocationItems,
  currencyMode,
  usdTryRate,
}: PortfolioAllocationCardProps) {
  const colorScheme = useColorScheme();
  const isDark = colorScheme === 'dark';
  const theme = Colors[isDark ? 'dark' : 'light'];

  const [selectedAllocKey, setSelectedAllocKey] = useState<AllocationKey | null>(null);

  const handleSelectAllocKey = async (key: AllocationKey) => {
    void Haptics.play('selection');
    setSelectedAllocKey((prev) => (prev === key ? null : key));
  };

  const activeAllocItem = selectedAllocKey
    ? allocationItems.find((item) => item.key === selectedAllocKey) || null
    : null;

  return (
    <View style={[styles.allocationCard, { backgroundColor: theme.surface, borderColor: theme.border }, CardDepth[isDark ? 'dark' : 'light'].standard]}>
      <View style={styles.allocationHeader}>
        <View>
          <Text style={[styles.allocationTitle, { color: theme.text }]}>Varlık Dağılımı</Text>
          <Text style={[styles.allocationSubtitle, { color: theme.textSecondary }]}>
            Varlığa dokunarak tutarını inceleyin
          </Text>
        </View>
      </View>

      {/* Segmented Color Bar (Touch Targets) */}
      <AllocationBar>
        {allocationItems.length === 0 ? (
          <View style={[styles.allocationSegment, { flex: 1, backgroundColor: theme.surfaceElevated }]} />
        ) : (
          allocationItems.map((item) => {
            const isSelected = selectedAllocKey === item.key;
            return (
              <Segment key={item.key} item={item} selected={isSelected} muted={!!activeAllocItem && !isSelected}
                onPress={() => handleSelectAllocKey(item.key)} />
            );
          })
        )}
      </AllocationBar>

      {/* Clean Borderless Legend Items (Transparent Background) */}
      <View style={styles.allocationLegendGrid}>
        {allocationItems.map((item) => {
          const isSelected = selectedAllocKey === item.key;
          return (
            <TouchableOpacity
              key={item.key}
              style={[
                styles.allocationLegendItem,
                { opacity: !activeAllocItem || isSelected ? 1 : 0.4 },
              ]}
              onPress={() => handleSelectAllocKey(item.key)}
              activeOpacity={0.7}
            >
              <View style={[styles.legendDot, { backgroundColor: item.dotColor }]} />
              <Text
                style={[
                  styles.legendLabelText,
                  {
                    color: isSelected ? theme.text : theme.textSecondary,
                    fontWeight: isSelected ? '800' : '600',
                  },
                ]}
                numberOfLines={1}
              >
                {item.label}
              </Text>
              <Text
                style={[
                  styles.legendPercentText,
                  {
                    color: isSelected ? theme.text : theme.textMuted,
                    fontWeight: isSelected ? '800' : '600',
                  },
                ]}
              >
                {item.pct === 0 ? '<%1' : `%${item.pct}`}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>

      {/* Selected Segment Quick Inspection Details */}
      {activeAllocItem && (
        <MotionView rise motionKey={JSON.stringify([activeAllocItem.key, activeAllocItem.pct, activeAllocItem.valueTry, currencyMode])}
          style={[
            styles.allocInspectionBox,
            { backgroundColor: theme.surfaceElevated, borderColor: theme.borderSubtle },
          ]}
        >
          <View style={styles.allocInspectionLeft}>
            <View style={[styles.allocInspectionDot, { backgroundColor: activeAllocItem.dotColor }]} />
            <View style={styles.allocInspectionTitles}>
              <Text style={[styles.allocInspectionTitle, { color: theme.text }]}>
                {activeAllocItem.fullName}
              </Text>
              <Text style={[styles.allocInspectionSubtitle, { color: theme.textSecondary }]}>
                Portföy Payı: {activeAllocItem.pct === 0 ? '<%1' : `%${activeAllocItem.pct}`}
              </Text>
            </View>
          </View>
          <Text style={[styles.allocInspectionVal, { color: theme.text }]}>
            {formatPortfolioValue(activeAllocItem.valueTry, currencyMode, usdTryRate)}
          </Text>
        </MotionView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  allocationCard: {
    borderRadius: 20,
    padding: 16,
    borderWidth: 1,
    marginBottom: 14,
  },
  allocationHeader: {
    marginBottom: 12,
  },
  allocationTitle: {
    fontSize: 15,
    fontWeight: '800',
    letterSpacing: -0.2,
  },
  allocationSubtitle: {
    fontSize: 11,
    fontWeight: '500',
    marginTop: 2,
  },
  allocationBarContainer: {
    transformOrigin: 'left center',
    alignItems: 'center',
    flexDirection: 'row',
    height: 14,
    borderRadius: 7,
    overflow: 'hidden',
    marginBottom: 14,
    gap: 2,
  },
  allocationSegment: {
    height: '100%',
    borderRadius: 4,
  },
  allocationLegendGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    rowGap: 8,
    columnGap: 14,
    justifyContent: 'flex-start',
  },
  allocationLegendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 2,
    gap: 5,
  },
  legendDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  legendLabelText: {
    fontSize: 12,
    letterSpacing: -0.1,
  },
  legendPercentText: {
    fontSize: 11,
    letterSpacing: -0.1,
  },
  allocInspectionBox: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    marginTop: 12,
  },
  allocInspectionLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  allocInspectionDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  allocInspectionTitles: {
    gap: 2,
  },
  allocInspectionTitle: {
    fontSize: 12,
    fontWeight: '800',
  },
  allocInspectionSubtitle: {
    fontSize: 10,
    fontWeight: '600',
  },
  allocInspectionVal: {
    fontSize: 13,
    fontWeight: '800',
  },
});
