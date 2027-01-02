import { Text } from '@/components/ui/app-text';
import { ScrollView, StyleSheet, TouchableOpacity } from 'react-native';

import { Colors } from '@/constants/theme';
import type { ExtendedMarketType } from '@/types/database';
import { MARKET_TABS } from './market-filter-chips';

interface TransactionCategoryFilterProps {
  category: ExtendedMarketType;
  onSelect: (category: ExtendedMarketType) => void;
  theme: typeof Colors.light | typeof Colors.dark;
  isDark: boolean;
}

export function TransactionCategoryFilter({
  category,
  onSelect,
  theme,
  isDark,
}: TransactionCategoryFilterProps) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.scroll}>
      {MARKET_TABS.map((tab) => {
        const isSelected = category === tab.id;
        return (
          <TouchableOpacity
            key={tab.id}
            style={[
              styles.pill,
              isSelected
                ? { backgroundColor: theme.tint, borderColor: theme.tint }
                : { backgroundColor: theme.surfaceElevated, borderColor: theme.borderSubtle },
            ]}
            onPress={() => onSelect(tab.id)}
            activeOpacity={0.7}
          >
            <Text style={[styles.label, { color: isSelected ? (isDark ? '#171416' : '#FFFFFF') : theme.textSecondary }]}>
              {tab.label}
            </Text>
          </TouchableOpacity>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { gap: 8, paddingBottom: 10 },
  pill: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 10, borderWidth: 1 },
  label: { fontSize: 12, fontWeight: '700' },
});
