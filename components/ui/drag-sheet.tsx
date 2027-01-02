import { useMemo, type PropsWithChildren } from 'react';
import { Alert, PanResponder, Platform, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { SlideInDown, useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { useReducedMotion } from '@/hooks/use-reduced-motion';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { Colors } from '@/constants/theme';

type Props = PropsWithChildren<{
  style?: StyleProp<ViewStyle>;
  onDismiss: () => void;
  confirm?: boolean;
  locked?: boolean;
}>;

export function shouldDismissSheet(distance: number, velocity: number) {
  return distance >= 96 || (distance >= 32 && velocity >= 0.8);
}

// Reanimated evaluates the system motion preference before the first native frame.
const entrance = SlideInDown.duration(260);

export function DragSheet({ children, style, onDismiss, confirm, locked }: Props) {
  const reduced = useReducedMotion();
  const theme = Colors[useColorScheme() === 'dark' ? 'dark' : 'light'];
  const y = useSharedValue(0);
  const movement = useAnimatedStyle(() => ({ transform: [{ translateY: y.value }] }));
  const pan = useMemo(() => {
    const reset = () => {
      y.value = reduced ? 0 : withSpring(0, { damping: 24, stiffness: 300, overshootClamping: true });
    };
    return PanResponder.create({
      onMoveShouldSetPanResponder: (_, g) => !locked && g.dy > 5 && g.dy > Math.abs(g.dx),
      onPanResponderMove: (_, g) => { if (!reduced) y.value = Math.max(0, g.dy); },
      onPanResponderTerminate: reset,
      onPanResponderRelease: (_, g) => {
        reset();
        if (locked || !shouldDismissSheet(g.dy, g.vy)) return;
        if (!confirm) return onDismiss();
        if (Platform.OS === 'web') {
          if (window.confirm('Kaydedilmemiş değişiklikler silinebilir. Kapatılsın mı?')) onDismiss();
          return;
        }
        Alert.alert('Form kapatılsın mı?', 'Kaydedilmemiş değişiklikler silinebilir.', [
          { text: 'Devam et', style: 'cancel' },
          { text: 'Kapat', style: 'destructive', onPress: onDismiss },
        ]);
      },
    });
  }, [locked, reduced, y, confirm, onDismiss]);

  return (
    <Animated.View entering={entrance} style={[style, movement]}>
      <View testID="sheet-handle" style={styles.handle} {...pan.panHandlers}>
        <View style={[styles.bar, { backgroundColor: theme.textMuted }]} />
      </View>
      {children}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  handle: { height: 40, alignItems: 'center', justifyContent: 'center' },
  bar: { width: 42, height: 4, borderRadius: 2 },
});
