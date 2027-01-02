import { useEffect, useState } from 'react';
import Animated, { cancelAnimation, FadeIn, FadeOut, useAnimatedStyle, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { useReducedMotion } from '@/hooks/use-reduced-motion';
import { Text } from '@/components/ui/app-text';
import { StyleSheet, View } from 'react-native';
import { Colors } from '@/constants/theme';
import { useAppTheme } from '@/context/theme-context';

export function LoadingSkeleton({ label, variant = 'list' }: { label: string; variant?: 'portfolio' | 'list' }) {
  const { colorScheme } = useAppTheme();
  const theme = Colors[colorScheme];
  const reduced = useReducedMotion();
  const [visible, setVisible] = useState(false);
  const [width, setWidth] = useState(0);
  const x = useSharedValue(-120);
  const motion = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }));
  useEffect(() => {
    const timer = setTimeout(() => setVisible(true), 200);
    return () => clearTimeout(timer);
  }, []);
  useEffect(() => {
    if (!visible || reduced || !width) return;
    x.value = -120;
    x.value = withRepeat(withTiming(width, { duration: 1400 }), -1, false);
    return () => cancelAnimation(x);
  }, [visible, reduced, width, x]);
  const block = { backgroundColor: theme.surfaceHighlight };
  const card = { backgroundColor: theme.surface, borderColor: theme.border };
  return <View accessible accessibilityRole="progressbar" accessibilityLabel={label} accessibilityState={{ busy: true }} style={styles.container}>
    <Text style={[styles.label, { color: theme.textSecondary }]}>{label}</Text>
    {visible && <Animated.View entering={reduced ? undefined : FadeIn.duration(180)}
      exiting={reduced ? undefined : FadeOut.duration(180)} testID="skeleton-cards" onLayout={e => setWidth(e.nativeEvent.layout.width)}
      importantForAccessibility="no-hide-descendants" accessibilityElementsHidden style={[styles.container, { overflow: 'hidden' }]}>
      {variant === 'portfolio' && <>
        <View style={[styles.card, card]}>
          <View style={[styles.heading, block]} /><View style={[styles.total, block]} />
          <View style={styles.row}><View style={[styles.detail, block]} /><View style={[styles.detail, block]} /></View>
          <View style={[styles.line, block]} />
        </View>
        <View style={[styles.card, card]}><View style={[styles.heading, block]} /><View style={[styles.allocation, block]} /></View>
      </>}
      <View style={[styles.card, card]}>{[0, 1, 2].map(row => <View key={row} style={styles.row}>
        <View style={[styles.icon, block]} /><View style={styles.textLines}><View style={[styles.heading, block]} /><View style={[styles.line, block]} /></View>
        <View style={[styles.amount, block]} />
      </View>)}</View>
      {!reduced && <Animated.View pointerEvents="none" style={[styles.shine, motion]}>
        <Svg width="100%" height="100%">
          <Defs><LinearGradient id="shine" x1="0%" x2="100%" y1="0%" y2="0%">
            <Stop offset="0" stopColor={theme.text} stopOpacity={0} />
            <Stop offset="0.5" stopColor={theme.text} stopOpacity={0.065} />
            <Stop offset="1" stopColor={theme.text} stopOpacity={0} />
          </LinearGradient></Defs>
          <Rect width="100%" height="100%" fill="url(#shine)" />
        </Svg>
      </Animated.View>}
    </Animated.View>}
  </View>;
}
const styles = StyleSheet.create({
  shine: { position: 'absolute', top: 0, bottom: 0, width: 120 },
  container: { gap: 14 }, label: { fontSize: 12, lineHeight: 18 },
  card: { borderRadius: 18, borderWidth: 1, padding: 18, gap: 20 }, row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  heading: { width: '52%', height: 14, borderRadius: 6 }, total: { width: '72%', height: 40, borderRadius: 9 },
  detail: { flex: 1, height: 18, borderRadius: 6 }, line: { width: '80%', height: 12, borderRadius: 5 },
  allocation: { height: 52, borderRadius: 10 }, icon: { width: 38, height: 38, borderRadius: 12 },
  textLines: { flex: 1, gap: 10 }, amount: { width: '22%', height: 16, borderRadius: 6 },
});
