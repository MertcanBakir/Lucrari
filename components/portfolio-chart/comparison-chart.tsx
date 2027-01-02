import React, { useMemo, useRef, useState } from 'react';
import { Text } from '@/components/ui/app-text';
import { PanResponder, StyleSheet, View } from 'react-native';
import Svg, { Line, Path } from 'react-native-svg';
import { useAppTheme } from '@/context/theme-context';
import { Colors } from '@/constants/theme';
import { BENCHMARKS, type Benchmark, type ComparisonPoint } from '@/services/portfolio/portfolio-comparison-service';
import { chartDateLabel, closestChartIndex } from '@/utils/portfolio-chart';
import { formatPercentage } from '@/utils/financial-formatters';

export function ComparisonChart({ points, selected }: { points: ComparisonPoint[]; selected: Benchmark[] }) {
  const { colorScheme } = useAppTheme();
  const theme = Colors[colorScheme === 'dark' ? 'dark' : 'light'];
  const [width, setWidth] = useState(0); const [index, setIndex] = useState<number | null>(null);
  const keys = useMemo(() => ['portfolio', ...selected] as const, [selected]);
  const geometry = useMemo(() => {
    const values = points.flatMap(p => keys.map(k => p[k]).filter((v): v is number => v !== null && Number.isFinite(v)));
    if (!values.length || width <= 24 || !points.length) return null;
    const min = Math.min(0, ...values); const max = Math.max(0, ...values); const padding = (max - min || 1) * 0.1;
    const lo = min - padding; const hi = max + padding;
    const start = Date.parse(points[0].date); const duration = Date.parse(points[points.length - 1].date) - start;
    const xs = points.map(p => duration ? 12 + (Date.parse(p.date) - start) / duration * (width - 24) : width / 2);
    const paths = keys.map(k => { let path = ''; let connected = false; points.forEach((p, i) => {
      const v = p[k]; if (v === null || !Number.isFinite(v)) { connected = false; return; }
      const y = 12 + (hi - v) / (hi - lo) * 216;
      if (connected && (k === 'TR_CPI' || k === 'US_CPI')) path += `H${xs[i].toFixed(2)} V${y.toFixed(2)} `;
      else path += `${connected ? 'L' : 'M'}${xs[i].toFixed(2)},${y.toFixed(2)} `;
      connected = true;
    }); return path; });
    return { xs, paths, lo, hi };
  }, [points, keys, width]);
  const origin = useRef(0);
  const responder = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) > Math.abs(g.dy),
    onPanResponderGrant: e => { origin.current = e.nativeEvent.locationX; setIndex(closestChartIndex(geometry?.xs ?? [], origin.current)); },
    onPanResponderMove: (_, g) => setIndex(closestChartIndex(geometry?.xs ?? [], origin.current + g.moveX - g.x0)),
    onPanResponderTerminationRequest: () => false,
  }), [geometry]);
  const current = Math.max(0, Math.min(index ?? points.length - 1, points.length - 1)); const point = points[current];
  return <View style={styles.container}>
    <Text style={{ color: theme.textSecondary }}>{point ? chartDateLabel(point.date, true) : '—'}</Text>
    {keys.map(k => <Text key={k} style={{ color: k === 'portfolio' ? theme.tint : BENCHMARKS.find(b => b.id === k)?.color }}>
      {k === 'portfolio' ? 'Portföy' : BENCHMARKS.find(b => b.id === k)?.label}: {formatPercentage(point?.[k])}</Text>)}
    <View style={styles.row}><View style={styles.axis}><Text style={{ color: theme.textSecondary, fontSize: 10 }}>{formatPercentage(geometry?.hi)}</Text><Text style={{ color: theme.textSecondary, fontSize: 10 }}>{formatPercentage(geometry?.lo)}</Text></View>
      <View style={styles.plot} testID="comparison-chart-plot" onLayout={e => setWidth(e.nativeEvent.layout.width)} {...responder.panHandlers}
        accessible accessibilityRole="adjustable" accessibilityLabel="Karşılaştırmalı getiri grafiği"
        accessibilityValue={{ min: 0, max: Math.max(0, points.length - 1), now: current, text: point ? `${chartDateLabel(point.date, true)}, ${keys.map(k => `${k === 'portfolio' ? 'Portföy' : BENCHMARKS.find(b => b.id === k)?.label}: ${formatPercentage(point[k])}`).join(', ')}` : 'Veri yok' }}
        accessibilityActions={[{ name: 'increment', label: 'Sonraki tarih' }, { name: 'decrement', label: 'Önceki tarih' }]}
        onAccessibilityAction={e => setIndex(Math.max(0, Math.min(points.length - 1, current + (e.nativeEvent.actionName === 'increment' ? 1 : -1))))}>
        {geometry && <Svg width={width} height={240}>{[12,120,228].map(y => <Line key={y} x1={0} x2={width} y1={y} y2={y} stroke={theme.borderSubtle} strokeDasharray="3 5" />)}
          {geometry.paths.map((path, i) => <Path key={keys[i]} d={path} fill="none" stroke={i === 0 ? theme.tint : BENCHMARKS.find(b => b.id === keys[i])?.color} strokeWidth={2.5} />)}
          {point && <Line x1={geometry.xs[current]} x2={geometry.xs[current]} y1={12} y2={228} stroke={theme.textMuted} strokeDasharray="3 4" />}</Svg>}
      </View></View>
    <Text style={{ color: theme.textMuted, fontSize: 11 }}>Başlangıç: {points[0] ? chartDateLabel(points[0].date, true) : '—'}</Text>
    <Text style={{ color: theme.textMuted, fontSize: 11 }}>Tarihleri incelemek için grafiğe dokunup kaydırın.</Text>
  </View>;
}
const styles = StyleSheet.create({ container: { gap: 8 }, row: { flexDirection: 'row', gap: 8, marginTop: 12 }, axis: { justifyContent: 'space-between', paddingVertical: 10 }, plot: { flex: 1, height: 240 } });
