import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Text } from '@/components/ui/app-text';
import { PanResponder, Platform, StyleSheet, View } from 'react-native';
import Animated, { useAnimatedProps, useSharedValue, withTiming, type SharedValue } from 'react-native-reanimated';
import { haptics as Haptics } from '@/services/feedback/haptics';
import Svg, { Circle, Line, Path } from 'react-native-svg';
import { useAppTheme } from '@/context/theme-context';
import { Colors } from '@/constants/theme';
import { buildChartGeometry, chartDateLabel, closestChartIndex } from '@/utils/portfolio-chart';
import { formatCurrency } from '@/utils/financial-formatters';
import type { PortfolioChartPoint, ChartMetric } from '@/types/portfolio-chart';
import type { CurrencyCode } from '@/types/database';

const HEIGHT = 240;
const AnimatedLine = Animated.createAnimatedComponent(Line);
const AnimatedCircle = Animated.createAnimatedComponent(Circle);
type ChartGeometry = NonNullable<ReturnType<typeof buildChartGeometry>>;

function ChartCursor({ cursorX, cursorY, cursorVisible, cursorRadius, color, mutedColor, surfaceColor }: {
  cursorX: SharedValue<number>;
  cursorY: SharedValue<number>;
  cursorVisible: SharedValue<number>;
  cursorRadius: SharedValue<number>;
  color: string;
  mutedColor: string;
  surfaceColor: string;
}) {
  const lineProps = useAnimatedProps(() => ({
    x1: cursorX.value, x2: cursorX.value, opacity: cursorVisible.value,
  }));
  const haloProps = useAnimatedProps(() => ({
    cx: cursorX.value, cy: cursorY.value, opacity: cursorVisible.value, r: cursorRadius.value + 4,
  }));
  const circleProps = useAnimatedProps(() => ({
    cx: cursorX.value, cy: cursorY.value, opacity: cursorVisible.value, r: cursorRadius.value,
  }));
  return <>
    <AnimatedLine y1={12} y2={HEIGHT - 12} stroke={mutedColor} strokeDasharray="3 4" animatedProps={lineProps} />
    <AnimatedCircle fill={color} fillOpacity={0.16} animatedProps={haloProps} />
    <AnimatedCircle fill={color} stroke={surfaceColor} strokeWidth={2} animatedProps={circleProps} />
  </>;
}

const ChartDrawing = React.memo(function ChartDrawing({
  geometry, width, dates, color, borderColor, mutedColor, surfaceColor,
  cursorX, cursorY, cursorVisible, cursorRadius,
}: {
  geometry: ChartGeometry;
  width: number;
  dates: string[];
  color: string;
  borderColor: string;
  mutedColor: string;
  surfaceColor: string;
  cursorX: SharedValue<number>;
  cursorY: SharedValue<number>;
  cursorVisible: SharedValue<number>;
  cursorRadius: SharedValue<number>;
}) {
  const zeroY = geometry.minimum <= 0 && geometry.maximum >= 0
    ? 12 + (geometry.maximum / (geometry.maximum - geometry.minimum)) * (HEIGHT - 24)
    : null;

  return <Svg pointerEvents="none" width={width} height={HEIGHT}>
    {[12, HEIGHT / 2, HEIGHT - 12].map(y => <Line key={y} x1={0} x2={width} y1={y} y2={y} stroke={borderColor} strokeDasharray="3 5" />)}
    {zeroY !== null && <Line x1={0} x2={width} y1={zeroY} y2={zeroY} stroke={mutedColor} strokeOpacity={0.65} strokeWidth={1.25} strokeDasharray="4 5" />}
    <Path d={geometry.path} fill="none" stroke={color} strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" />
    {geometry.coordinates.map((p, i) => p.y !== null && (dates.length === 1 || geometry.coordinates[i - 1]?.y == null || geometry.coordinates[i + 1]?.y == null)
      ? <Circle key={dates[i]} cx={p.x} cy={p.y} r={3} fill={color} /> : null)}
    <ChartCursor cursorX={cursorX} cursorY={cursorY} cursorVisible={cursorVisible} cursorRadius={cursorRadius}
      color={color} mutedColor={mutedColor} surfaceColor={surfaceColor} />
  </Svg>;
});

export function PortfolioLineChart({ points, currency, metric }: { points: PortfolioChartPoint[]; currency: CurrencyCode; metric: ChartMetric }) {
  const { colorScheme } = useAppTheme();
  const theme = Colors[colorScheme === 'dark' ? 'dark' : 'light'];
  const [width, setWidth] = useState(0);
  const [selected, setSelected] = useState<number | null>(null);
  const geometry = useMemo(() => buildChartGeometry(points, width, HEIGHT, metric === 'PNL'), [points, width, metric]);
  const xs = useMemo(() => geometry?.coordinates.map(p => p.x) ?? [], [geometry]);
  const dates = useMemo(() => points.map(p => p.date), [points]);
  const cursorX = useSharedValue(0);
  const cursorY = useSharedValue(0);
  const cursorVisible = useSharedValue(0);
  const cursorRadius = useSharedValue(5);
  const selectedRef = useRef<number | null>(null);
  const gestureOrigin = useRef(0);
  const lastHapticAt = useRef(-Infinity);
  const hapticPending = useRef(false);
  const responder = useMemo(() => {
    const tick = (event: 'open' | 'selection' | 'close') => {
      const now = Date.now();
      if (Platform.OS === 'web' || hapticPending.current || now - lastHapticAt.current < 80) return;
      lastHapticAt.current = now;
      hapticPending.current = true;
      void Haptics.play(event).finally(() => { hapticPending.current = false; });
    };
    const selectAt = (location: number) => {
      const next = closestChartIndex(xs, location);
      if (next < 0 || next === selectedRef.current) return;
      selectedRef.current = next;
      const coordinate = geometry?.coordinates[next];
      if (coordinate) {
        cursorX.value = coordinate.x;
        cursorY.value = coordinate.y ?? 0;
        cursorVisible.value = coordinate.y === null ? 0 : 1;
      }
      setSelected(next);
      tick('selection');
    };
    return PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: (_, gesture) => xs.length > 0 && Math.abs(gesture.dx) > Math.abs(gesture.dy),
      onPanResponderGrant: event => {
        cursorRadius.value = withTiming(7, { duration: 90 });
        if (xs.length) tick('open');
        gestureOrigin.current = event.nativeEvent.locationX;
        selectAt(gestureOrigin.current);
      },
      onPanResponderRelease: () => { if (xs.length) tick('close'); cursorRadius.value = withTiming(5, { duration: 140 }); },
      onPanResponderTerminate: () => { cursorRadius.value = 5; },
      onPanResponderMove: (_, gesture) => selectAt(gestureOrigin.current + gesture.moveX - gesture.x0),
      // Keep the inspected date on release; parent scrolling must not steal scrubbing.
      onPanResponderTerminationRequest: () => false,
      onShouldBlockNativeResponder: () => true,
    });
  }, [xs, geometry, cursorX, cursorY, cursorVisible, cursorRadius]);
  const index = selected === null ? points.length - 1 : Math.max(0, Math.min(selected, points.length - 1));
  const point = points[index];
  const color = metric === 'VALUE' ? theme.tint : (point?.value ?? 0) < 0 ? theme.negative : theme.positive;
  useEffect(() => {
    selectedRef.current = index;
    const coordinate = geometry?.coordinates[index];
    cursorX.value = coordinate?.x ?? 0;
    cursorY.value = coordinate?.y ?? 0;
    cursorVisible.value = coordinate?.y == null ? 0 : 1;
  }, [geometry, index, cursorX, cursorY, cursorVisible]);

  return <View style={styles.container}>
    <Text style={[styles.date, { color: theme.textSecondary }]}>{point ? chartDateLabel(point.date, true) : '—'}</Text>
    <Text testID="chart-selected-value" style={[styles.value, { color: theme.text }]}>{formatCurrency(point?.value, currency)}</Text>
    <View style={styles.plotRow}>
      <View style={styles.axis}>
        <Text style={[styles.axisLabel, { color: theme.textSecondary }]}>{formatCurrency(geometry?.maximum, currency)}</Text>
        <Text style={[styles.axisLabel, { color: theme.textSecondary }]}>{formatCurrency(geometry?.minimum, currency)}</Text>
      </View>
      <View testID="portfolio-chart-plot" style={styles.plot} onLayout={event => setWidth(event.nativeEvent.layout.width)} {...responder.panHandlers}
        accessible accessibilityRole="adjustable" accessibilityLabel="Portföy geçmiş grafiği"
        accessibilityValue={{ min: 0, max: Math.max(0, points.length - 1), now: index, text: point ? `${chartDateLabel(point.date, true)}, ${formatCurrency(point.value, currency)}` : 'Veri yok' }}
        accessibilityActions={[{ name: 'increment', label: 'Sonraki tarih' }, { name: 'decrement', label: 'Önceki tarih' }]}
        onAccessibilityAction={event => setSelected(Math.max(0, Math.min(points.length - 1, index + (event.nativeEvent.actionName === 'increment' ? 1 : -1))))}>
        {geometry && <ChartDrawing geometry={geometry} width={width} dates={dates} color={color}
          borderColor={theme.borderSubtle} mutedColor={theme.textMuted} surfaceColor={theme.surface}
          cursorX={cursorX} cursorY={cursorY} cursorVisible={cursorVisible} cursorRadius={cursorRadius} />}
      </View>
    </View>
    <View style={styles.dates}>
      <Text style={[styles.axisLabel, { color: theme.textSecondary }]}>{points[0] && chartDateLabel(points[0].date)}</Text>
      <Text style={[styles.axisLabel, { color: theme.textSecondary }]}>{point && chartDateLabel(points[points.length - 1].date)}</Text>
    </View>
    <Text style={[styles.hint, { color: theme.textMuted }]}>Tarihleri incelemek için grafiğe dokunup kaydırın.</Text>
  </View>;
}
const styles = StyleSheet.create({
  container: { gap: 8 }, date: { fontSize: 13 }, value: { fontVariant: ['tabular-nums'], fontSize: 29, fontWeight: '800' },
  plotRow: { flexDirection: 'row', gap: 8, marginTop: 16 }, axis: { justifyContent: 'space-between', paddingVertical: 10, maxWidth: 100 },
  axisLabel: { fontSize: 12, fontVariant: ['tabular-nums'] }, plot: { flex: 1, height: HEIGHT },
  dates: { flexDirection: 'row', justifyContent: 'space-between' }, hint: { fontSize: 11, marginTop: 8 },
});
