import Animated, { useAnimatedStyle, useSharedValue, withSequence, withTiming } from 'react-native-reanimated';
import { Tabs, usePathname } from 'expo-router';
import React, { useContext, useEffect, useState } from 'react';
import { FontReady } from '@/components/ui/app-text';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { StyleSheet, View } from 'react-native';

import { HapticTab } from '@/components/haptic-tab';
import { IconSymbol } from '@/components/ui/icon-symbol';
import { Colors } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';

const sections = [
  { route: 'investments', label: 'Portföy', icon: 'chart.pie', selectedIcon: 'chart.pie.fill' },
  { route: 'index', label: 'Ana Sayfa', icon: 'house', selectedIcon: 'house.fill' },
  { route: 'agent', label: 'Analiz', icon: 'sparkles', selectedIcon: 'sparkles' },
  { route: 'menu', label: 'Menü', icon: 'line.3.horizontal', selectedIcon: 'line.3.horizontal' },
] as const;

function SlidingIndicator({ color }: { color: string }) {
  const path = usePathname();
  const [width, setWidth] = useState(0);
  const index = sections.findIndex(item => path === (item.route === 'index' ? '/' : '/' + item.route));
  const position = useSharedValue(index);
  useEffect(() => {
    if (index >= 0) position.value = withTiming(index, { duration: 220 });
  }, [index, position]);
  const motion = useAnimatedStyle(() => ({
    transform: [{ translateX: width * (position.value + 0.5) / sections.length - 24 }],
  }));
  return <View pointerEvents="none" style={StyleSheet.absoluteFill} onLayout={event => setWidth(event.nativeEvent.layout.width)}>
    {width > 0 && <Animated.View style={[styles.indicator, { backgroundColor: color }, motion]} />}
  </View>;
}

function TabIcon({ focused, color, item }: { focused: boolean; color: string; item: typeof sections[number] }) {
  const scale = useSharedValue(1);
  useEffect(() => {
    scale.value = focused ? withSequence(withTiming(1.09, { duration: 90 }), withTiming(1, { duration: 130 }))
      : withTiming(0.96, { duration: 140 });
  }, [scale, focused]);
  const motion = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  return <Animated.View style={motion}>
    <IconSymbol size={23} name={focused ? item.selectedIcon : item.icon} color={color} />
  </Animated.View>;
}

export default function TabLayout() {
  const fontsReady = useContext(FontReady);
  const bottom = Math.max(useSafeAreaInsets().bottom, 8);
  const colorScheme = useColorScheme();
  const isDark = colorScheme === 'dark';
  const theme = Colors[isDark ? 'dark' : 'light'];

  return (
    <Tabs
      initialRouteName="index"
      screenOptions={{
        tabBarActiveTintColor: theme.tabIconSelected,
        tabBarInactiveTintColor: theme.tabIconDefault,
        headerShown: false,
        tabBarButton: HapticTab,
        tabBarLabelPosition: 'below-icon',
        tabBarBackground: () => <SlidingIndicator color={theme.tintMuted} />,
        tabBarStyle: {
          backgroundColor: theme.tabBarBackground,
          borderTopColor: theme.tabBarBorder,
          borderTopWidth: 1,
          height: 60 + bottom,
          paddingBottom: bottom,
          paddingTop: 8,
        },
        tabBarLabelStyle: {
          fontSize: 12,
          fontFamily: fontsReady ? 'InterMedium' : undefined,
          letterSpacing: 0.2,
        },
      }}>
      {sections.map((item) => (
        <Tabs.Screen
          key={item.route}
          name={item.route}
          options={{
            title: item.label,
            tabBarLabel: item.label,
            tabBarIcon: ({ color, focused }) => (
              <TabIcon focused={focused} color={color} item={item} />
            ),
          }}
        />
      ))}
    </Tabs>
  );
}

const styles = StyleSheet.create({
  indicator: { position: 'absolute', top: 11, width: 48, height: 29, borderRadius: 16 },
});
