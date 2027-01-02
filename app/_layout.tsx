import { useFonts } from 'expo-font';
import { FontReady } from '@/components/ui/app-text';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { ServerManagementProvider } from '@/hooks/use-server-management';
import React, { useEffect } from 'react';
import { useRemoteDiagnostics } from '@/hooks/use-remote-diagnostics';
import { FeedbackToast } from '@/components/feedback/feedback-toast';
import { useNotificationLifecycle } from '@/hooks/use-notifications';
import * as SplashScreen from 'expo-splash-screen';
import { DarkTheme, DefaultTheme, ThemeProvider as NavigationThemeProvider } from '@react-navigation/native';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import 'react-native-reanimated';

import { ThemeProvider as AppThemeProvider, useAppTheme } from '@/context/theme-context';
import { AuthProvider, useAuth } from '@/context/auth-context';
import { useNetworkStatus, NetworkProvider } from '@/context/network-context';
import { OfflineBanner } from '@/components/feedback/offline-banner';

SplashScreen.setOptions({ duration: 140, fade: true });
SplashScreen.preventAutoHideAsync().catch(() => {});

export const unstable_settings = {
  initialRouteName: '(tabs)',
};

function RootContent() {
  const [fontsReady, fontError] = useFonts({
    InterRegular: require('../assets/fonts/inter_regular.ttf'),
    InterMedium: require('../assets/fonts/inter_medium.ttf'),
    InterSemiBold: require('../assets/fonts/inter_semibold.ttf'),
    InterBold: require('../assets/fonts/inter_bold.ttf'),
  });
  useNotificationLifecycle();
  useRemoteDiagnostics();
  const { colorScheme } = useAppTheme();
  const { isAuthReady, isAuthenticated, retryAuth } = useAuth();
  const { isOffline } = useNetworkStatus();
  const wasOffline = React.useRef(false);
  useEffect(() => {
    if (wasOffline.current && !isOffline && !isAuthenticated) void retryAuth();
    wasOffline.current = isOffline;
  }, [isOffline, isAuthenticated, retryAuth]);

  const splashHidden = React.useRef(false);
  useEffect(() => {
    if (splashHidden.current || !isAuthReady || (!fontsReady && !fontError)) return;
    splashHidden.current = true;
    void SplashScreen.hideAsync().catch(() => {});
  }, [isAuthReady, fontsReady, fontError]);

  return (
    <FontReady.Provider value={fontsReady}>
      <NavigationThemeProvider value={colorScheme === 'dark' ? DarkTheme : DefaultTheme}>
        <Stack>
          <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
          <Stack.Screen name="notification-settings" options={{ headerShown: false }} />
          <Stack.Screen name="notification-portfolio" options={{ headerShown: false }} />
          <Stack.Screen name="portfolio-chart" options={{ headerShown: false }} />
          <Stack.Screen name="portfolio-activity" options={{ headerShown: false }} />
          <Stack.Screen name="system-health" options={{ headerShown: false }} />
          <Stack.Screen name="agent-health" options={{ headerShown: false }} />
          <Stack.Screen name="supabase-health" options={{ headerShown: false }} />
        </Stack>
        <FeedbackToast />
        <OfflineBanner />
        <StatusBar style={colorScheme === 'dark' ? 'light' : 'dark'} />
      </NavigationThemeProvider>
    </FontReady.Provider>
  );
}

export default function RootLayout() {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <AppThemeProvider>
        <NetworkProvider><AuthProvider><ServerManagementProvider><RootContent /></ServerManagementProvider></AuthProvider></NetworkProvider>
      </AppThemeProvider>
    </GestureHandlerRootView>
  );
}
