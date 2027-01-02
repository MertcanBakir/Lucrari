import { StyleSheet, TouchableOpacity, type TouchableOpacityProps } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

const AnimatedTouch = Animated.createAnimatedComponent(TouchableOpacity);

type Props = TouchableOpacityProps & { card?: boolean; animateColor?: boolean };

export function TouchFeedback({ card, animateColor, style, onPressIn, onPressOut, ...props }: Props) {
  const scale = useSharedValue(1);
  const colors = animateColor ? StyleSheet.flatten(style) : undefined;
  const background = colors?.backgroundColor;
  const border = colors?.borderColor;
  const motion = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
    ...(typeof background === 'string' && typeof border === 'string' ? {
      backgroundColor: withTiming(background, { duration: 160 }),
      borderColor: withTiming(border, { duration: 160 }),
    } : {}),
  }));
  return (
    <AnimatedTouch
      {...props}
      style={[style, motion]}
      onPressIn={event => {
        scale.value = withTiming(card ? 0.98 : 0.96, { duration: 80 });
        onPressIn?.(event);
      }}
      onPressOut={event => {
        scale.value = withTiming(1, { duration: 160 });
        onPressOut?.(event);
      }}
    />
  );
}
