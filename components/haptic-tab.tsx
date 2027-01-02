import { BottomTabBarButtonProps } from '@react-navigation/bottom-tabs';
import { PlatformPressable } from '@react-navigation/elements';
import { haptics as Haptics } from '@/services/feedback/haptics';

export function HapticTab(props: BottomTabBarButtonProps) {
  return (
    <PlatformPressable
      {...props}
      onPress={(ev) => {
        if (!props.accessibilityState?.selected) void Haptics.play('navigation');
        props.onPress?.(ev);
      }}
    />
  );
}
