import React, { useMemo, useState } from 'react';
import { Text } from '@/components/ui/app-text';
import { StyleSheet, TouchableOpacity, View } from 'react-native';

import { Colors } from '@/constants/theme';
import { useAppTheme } from '@/context/theme-context';
import type { AnalysisStatistics, AnalysisStatisticsPartialField } from '@/types/analysis';
import { getTimelineGeometry } from '@/utils/analysis-statistics';

const numberFormat = new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 2 });
const formatNumber = (value: number | null) => value === null ? '—' : numberFormat.format(value);
const formatSeconds = (value: number | null) => value === null ? '—' : `${formatNumber(value)} sn`;

export function AnalysisStatisticsView({ statistics }: { statistics: AnalysisStatistics }) {
  const { colorScheme } = useAppTheme();
  const theme = Colors[colorScheme === 'dark' ? 'dark' : 'light'];
  const [trackWidth, setTrackWidth] = useState(0);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const { summary } = statistics;
  const { axisEnd, bars } = useMemo(() => getTimelineGeometry(statistics), [statistics]);
  const selected = bars.find((bar) => bar.id === selectedId);
  const count = (value: number | null, field?: AnalysisStatisticsPartialField) =>
    `${formatNumber(value)}${value !== null && field && summary.partialFields.includes(field) ? ' + ?' : ''}`;
  const metrics = [
    ['Toplam analiz süresi', formatSeconds(summary.totalSeconds)],
    ['Analiz öncesi hazırlık', formatSeconds(summary.preAnalysisSeconds)],
    ['Paralel analiz süresi', formatSeconds(summary.parallelSeconds)],
    ['LLM çağrısı', count(summary.llmCalls)],
    ['Giriş tokenı', count(summary.inputTokens, 'input_tokens')],
    ['Çıkış tokenı', count(summary.outputTokens, 'output_tokens')],
    ['HTTP isteği', count(summary.httpRequests, 'http_requests')],
    ['Tekrar deneme', count(summary.retries)],
    ['Zaman aşımı', count(summary.timeouts)],
    ['Alternatif kaynak', count(summary.fallbacks, 'fallbacks')],
  ];
  const barColors = [theme.tint, theme.info, theme.positive, theme.warning, theme.negative];

  return (
    <View style={styles.container}>
      <Text accessibilityRole="header" style={[styles.heading, { color: theme.text }]}>Genel performans özeti</Text>
      <View style={styles.metrics}>
        {metrics.map(([label, value]) => (
          <View key={label} style={[styles.metric, { backgroundColor: theme.backgroundSecondary, borderColor: theme.borderSubtle }]}>
            <Text style={[styles.metricLabel, { color: theme.textSecondary }]}>{label}</Text>
            <Text style={[styles.metricValue, { color: theme.text }]}>{value}</Text>
          </View>
        ))}
      </View>
      {summary.partialFields.length > 0 && <Text style={[styles.note, { color: theme.textSecondary }]}>+ ? eksik ölçümler olabileceğini gösterir.</Text>}
      {bars.length > 0 && (
        <View style={styles.timeline}>
          <Text accessibilityRole="header" style={[styles.heading, { color: theme.text }]}>Agent çalışma zaman çizelgesi</Text>
          <Text style={[styles.note, { color: theme.textSecondary }]}>Tüm çalışmalar aynı zaman ekseninde gösterilir.</Text>
          <View style={styles.axis}>
            <Text style={[styles.axisText, { color: theme.textMuted }]}>0 sn</Text>
            <Text style={[styles.axisText, { color: theme.textMuted }]}>{formatSeconds(axisEnd)}</Text>
          </View>
          {bars.map((bar, index) => {
            const width = axisEnd > 0 && trackWidth > 0 ? Math.min(trackWidth, Math.max(3, bar.widthRatio * trackWidth)) : 0;
            const left = Math.max(0, Math.min(bar.startRatio * trackWidth, trackWidth - width));
            return (
              <TouchableOpacity
                key={bar.id}
                accessibilityRole="button"
                accessibilityLabel={`${bar.label}, süre ${formatSeconds(bar.durationSeconds)}, ayrıntıları göster`}
                accessibilityState={{ selected: selectedId === bar.id }}
                onPress={() => setSelectedId((previous) => previous === bar.id ? null : bar.id)}
                style={styles.timelineRow}
              >
                <View style={styles.rowHeading}>
                  <Text style={[styles.agentName, { color: theme.text }]}>{bar.label}</Text>
                  <Text style={[styles.duration, { color: theme.textSecondary }]}>{formatSeconds(bar.durationSeconds)}</Text>
                </View>
                <View
                  testID={`timeline-track-${bar.id}`}
                  onLayout={index === 0 ? (event) => setTrackWidth(event.nativeEvent.layout.width) : undefined}
                  style={[styles.track, { backgroundColor: theme.backgroundSecondary }]}
                >
                  {width > 0 && <View testID={`timeline-bar-${bar.id}`} style={[styles.bar, { left, width, backgroundColor: barColors[index % barColors.length] }]} />}
                </View>
              </TouchableOpacity>
            );
          })}
          {selected && (
            <View accessibilityLiveRegion="polite" style={[styles.selection, { backgroundColor: theme.backgroundSecondary, borderColor: theme.borderSubtle }]}>
              <Text style={[styles.selectedName, { color: theme.text }]}>{selected.label}</Text>
              <Text style={[styles.note, { color: theme.textSecondary }]}>Başlangıç: {formatSeconds(selected.startSeconds)} · Bitiş: {formatSeconds(selected.endSeconds)} · Süre: {formatSeconds(selected.durationSeconds)}</Text>
            </View>
          )}
          {axisEnd === 0 && <Text style={[styles.note, { color: theme.textSecondary }]}>Zaman ekseni için süre ölçümü bulunmuyor.</Text>}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: 12 },
  heading: { fontSize: 15, fontWeight: '800' },
  metrics: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', gap: 8 },
  metric: { width: '48%', flexGrow: 1, borderWidth: 1, borderRadius: 11, padding: 10, gap: 5, minWidth: 0 },
  metricLabel: { fontSize: 12, lineHeight: 17 },
  metricValue: { fontSize: 16, fontWeight: '800', flexShrink: 1 },
  note: { fontSize: 12, lineHeight: 18 },
  timeline: { gap: 10, marginTop: 4 },
  axis: { flexDirection: 'row', justifyContent: 'space-between' },
  axisText: { fontSize: 11 },
  timelineRow: { gap: 5, paddingVertical: 4 },
  rowHeading: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 8 },
  agentName: { flex: 1, fontSize: 13, fontWeight: '700', flexShrink: 1 },
  duration: { fontSize: 12 },
  track: { height: 12, borderRadius: 6, overflow: 'hidden' },
  bar: { position: 'absolute', height: 12, borderRadius: 6 },
  selection: { borderRadius: 10, borderWidth: 1, padding: 10, gap: 4 },
  selectedName: { fontSize: 13, fontWeight: '800' },
});
