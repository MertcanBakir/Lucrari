import { useEffect, useLayoutEffect, useRef, useState, type PropsWithChildren } from 'react';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { Text } from '@/components/ui/app-text';
import { useReducedMotion } from '@/hooks/use-reduced-motion';
import { formatPortfolioValue, type CurrencyMode } from '@/utils/financial-math';
import { StyleSheet, View, type TextProps } from 'react-native';

type TotalProps = TextProps & { value: number | null; mode: CurrencyMode; rate: number | null };

// Only interpolate complete, like-for-like amounts. Assistive technology always gets the final value.
export function AnimatedTotal({ value, mode, rate, ...props }: TotalProps) {
  const reduced = useReducedMotion();
  const previous = useRef({ value, mode, rate });
  const [frame, setFrame] = useState<number | null>(null);
  const label = formatPortfolioValue(value, mode, rate);
  useLayoutEffect(() => {
    const from = previous.current;
    previous.current = { value, mode, rate };
    setFrame(null);
    const start = from.value;
    if (reduced || start === null || value === null || start === value || mode !== from.mode ||
        (mode === 'USD' && rate !== from.rate) || !Number.isFinite(start) || !Number.isFinite(value)) return;
    const began = Date.now();
    let id: number;
    let last = -50;
    const step = () => {
      const elapsed = Date.now() - began;
      if (elapsed >= 400 || elapsed < 0) { setFrame(null); return; }
      if (elapsed - last >= 32) {
        last = elapsed;
        setFrame(value + (start - value) * (1 - elapsed / 400) ** 3);
      }
      id = requestAnimationFrame(step);
    };
    step();
    return () => cancelAnimationFrame(id);
  }, [value, mode, rate, reduced]);
  return <Text {...props} accessibilityLabel={label}>
    {frame === null || reduced || previous.current.mode !== mode ? label : formatPortfolioValue(frame, mode, rate)}
  </Text>;
}

export function PriceFlash({ price, up, down, children }: PropsWithChildren<{
  price: number | null; up: string; down: string;
}>) {
  const previous = useRef(price);
  const opacity = useSharedValue(0);
  const fill = useSharedValue(up);
  const style = useAnimatedStyle(() => ({ backgroundColor: fill.value, opacity: opacity.value }));
  useEffect(() => {
    const old = previous.current;
    previous.current = price;
    if (price == null || old == null || old === price) { opacity.value = 0; return; }
    fill.value = price > old ? up : down;
    opacity.value = 1;
    opacity.value = withTiming(0, { duration: 420 });
  }, [price, up, down, fill, opacity]);
  return <View>
    <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { borderRadius: 6 }, style]} />
    {children}
  </View>;
}
