import { useEffect, useRef, useState } from 'react';
import { StyleSheet } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { haptics } from '@/services/feedback/haptics';
import { useReducedMotion } from '@/hooks/use-reduced-motion';

// Native RefreshControl reports a pull only once the activation threshold is crossed.
export function usePullRefresh(refreshing: boolean, refresh: () => void, failed: boolean, color: string) {
  const pending = useRef(false);
  const unlock = useRef<ReturnType<typeof setTimeout> | null>(null);
  const wasRefreshing = useRef(refreshing);
  useEffect(() => () => {
    if (unlock.current !== null) clearTimeout(unlock.current);
  }, []);
  const [completed, setCompleted] = useState(0);
  const reduced = useReducedMotion();
  const progress = useSharedValue(1);
  const { top } = useSafeAreaInsets();
  const style = useAnimatedStyle(() => ({
    opacity: 1 - progress.value, transform: [{ scaleX: 0.3 + progress.value * 0.7 }],
  }));
  useEffect(() => {
    if (refreshing && unlock.current !== null) clearTimeout(unlock.current);
    const ended = wasRefreshing.current && !refreshing;
    wasRefreshing.current = refreshing;
    if (!ended || !pending.current) return;
    pending.current = false;
    if (!failed) setCompleted(n => n + 1);
  }, [refreshing, failed]);
  useEffect(() => {
    if (!completed || reduced) return;
    progress.value = 0;
    progress.value = withTiming(1, { duration: 480 });
  }, [completed, reduced, progress]);
  function pull() {
    if (refreshing || pending.current) return;
    pending.current = true;
    // A guarded or instantly completed request may never render a busy state.
    unlock.current = setTimeout(() => { pending.current = false; }, 800);
    void haptics.play('selection');
    refresh();
  }
  return {
    pull,
    indicator: reduced ? null : <Animated.View pointerEvents="none" style={[styles.line, { top, backgroundColor: color }, style]} />,
  };
}

const styles = StyleSheet.create({
  line: { height: 3, borderRadius: 2, position: 'absolute', alignSelf: 'center', width: '50%', zIndex: 2 },
});
