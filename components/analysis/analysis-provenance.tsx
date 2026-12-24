import React from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { SafeMarkdown } from '@/components/analysis/safe-markdown';
import { Colors } from '@/constants/theme';
import { useAppTheme } from '@/context/theme-context';

const LABELS: Record<string, string> = {
  finbotagents_version: 'FinBotAgents sürümü', analysis_date: 'Analiz tarihi',
  analysis_horizon: 'Analiz vadesi', configuration: 'Analiz yapılandırması',
  configured_data_sources: 'Yapılandırılmış veri kaynakları', data_freshness: 'Veri güncelliği',
  quick: 'Hızlı model', deep: 'Derin model', provider: 'Sağlayıcı', model: 'Model',
  research_rounds: 'Araştırma turu', risk_rounds: 'Risk turu', analysts: 'Analistler', language: 'Dil',
  technical_indicators: 'Teknik göstergeler', fundamental_data: 'Temel veriler', news_data: 'Haberler',
  macro_data: 'Makro veriler', market: 'Piyasa verileri',
};

function label(key: string): string {
  return LABELS[key] ?? key.replace(/[_-]+/g, ' ');
}

export function AnalysisProvenance({ source, showRisk }: { source: string; showRisk: boolean }) {
  const { colorScheme } = useAppTheme();
  const theme = Colors[colorScheme === 'dark' ? 'dark' : 'light'];
  let data: unknown;
  try { data = JSON.parse(source); } catch { return <SafeMarkdown source={source} />; }
  if (!data || typeof data !== 'object' || Array.isArray(data)) return <SafeMarkdown source={source} />;

  const renderValue = (value: unknown, depth: number): React.ReactNode => {
    if (value === null) return '—';
    if (Array.isArray(value)) return value.map((item) => typeof item === 'object' ? JSON.stringify(item) : String(item)).join(', ') || '—';
    if (typeof value !== 'object') {
      if (value === 'not_independently_verified') return 'Bağımsız olarak doğrulanmadı';
      return String(value);
    }
    if (depth >= 6) return JSON.stringify(value);
    return Object.entries(value as Record<string, unknown>).filter(([key]) => showRisk || key !== 'risk_rounds').map(([key, child]) => (
      <View key={key} style={[styles.row, { borderColor: theme.borderSubtle }]}>
        <Text style={[styles.label, { color: theme.textSecondary }]}>{label(key)}</Text>
        {child !== null && typeof child === 'object' && !Array.isArray(child)
          ? <View style={styles.nested}>{renderValue(child, depth + 1)}</View>
          : <Text selectable style={[styles.value, { color: theme.text }]}>{renderValue(child, depth + 1)}</Text>}
      </View>
    ));
  };

  return <View>{renderValue(data, 0)}</View>;
}

const styles = StyleSheet.create({
  row: { borderBottomWidth: StyleSheet.hairlineWidth, paddingVertical: 8, gap: 4 },
  label: { fontSize: 12, fontWeight: '700' },
  value: { fontSize: 14, lineHeight: 20 },
  nested: { paddingLeft: 10 },
});
