import { Text } from '@/components/ui/app-text';
import { StyleSheet, TouchableOpacity, View } from 'react-native';

import { Colors } from '@/constants/theme';
import type { InstrumentWithPrice } from '@/services/portfolio/instrument-service';
import { formatCurrency } from '@/utils/financial-formatters';

interface TransactionInstrumentCardProps {
  instrument: InstrumentWithPrice;
  isChosen: boolean;
  onPress: () => void;
  theme: typeof Colors.light | typeof Colors.dark;
  ownedQuantity?: number;
}

export function TransactionInstrumentCard({
  instrument,
  isChosen,
  onPress,
  theme,
  ownedQuantity,
}: TransactionInstrumentCardProps) {
  return (
    <TouchableOpacity
      style={[
        styles.card,
        {
          backgroundColor: isChosen ? theme.tintMuted : theme.surfaceElevated,
          borderColor: isChosen ? theme.tint : theme.borderSubtle,
        },
      ]}
      onPress={onPress}
      activeOpacity={0.7}
    >
      <View style={styles.top}>
        <Text style={[styles.symbol, { color: theme.text }]}>{instrument.symbol}</Text>
        <Text style={[styles.market, { color: theme.tint }]}>{instrument.market}</Text>
      </View>
      <Text style={[styles.name, { color: theme.textSecondary }]} numberOfLines={1}>
        {instrument.companyName}
      </Text>
      {ownedQuantity !== undefined && (
        <View style={[styles.ownedBadge, { backgroundColor: theme.surfaceHighlight }]}>
          <Text style={[styles.ownedBadgeText, { color: theme.tint }]}>
            Mevcut: {ownedQuantity} Adet
          </Text>
        </View>
      )}
      <Text style={[styles.price, { color: theme.text }]}>
        {instrument.hasPrice && instrument.price !== null
          ? formatCurrency(instrument.price, instrument.currency)
          : '—'}
      </Text>
      {ownedQuantity === undefined && instrument.isStale && (
        <Text style={[styles.staleHint, { color: theme.warning }]}>Eski Fiyat</Text>
      )}
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  card: { width: 132, padding: 10, borderRadius: 12, borderWidth: 1, gap: 3 },
  top: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  symbol: { fontSize: 13, fontWeight: '800' },
  market: { fontSize: 9, fontWeight: '800' },
  name: { fontSize: 10, fontWeight: '500' },
  ownedBadge: { paddingHorizontal: 6, paddingVertical: 2, borderRadius: 6, alignSelf: 'flex-start', marginTop: 2 },
  ownedBadgeText: { fontSize: 9, fontWeight: '800' },
  price: { fontSize: 12, fontWeight: '800', marginTop: 2 },
  staleHint: { fontSize: 9, fontWeight: '700', marginTop: 1 },
});
