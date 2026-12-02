import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useColorScheme as useDeviceColorScheme } from 'react-native';
import { createScopedLogger } from '@/utils/logger';

const log = createScopedLogger('ThemeContext');
const THEME_MODE_KEY = 'lucrari.themeMode';

export type ThemeMode = 'dark' | 'light' | 'system';

interface ThemeContextType {
  colorScheme: 'dark' | 'light';
  themeMode: ThemeMode;
  setThemeMode: (mode: ThemeMode) => void;
  toggleTheme: () => void;
}

const ThemeContext = createContext<ThemeContextType>({
  colorScheme: 'dark',
  themeMode: 'system',
  setThemeMode: () => {},
  toggleTheme: () => {},
});

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const deviceColorScheme = useDeviceColorScheme();
  const [themeMode, setThemeModeState] = useState<ThemeMode>('system');
  const hasSelectedThemeRef = useRef(false);
  const storageWriteRef = useRef(Promise.resolve());

  useEffect(() => {
    let isActive = true;
    AsyncStorage.getItem(THEME_MODE_KEY)
      .then((storedMode) => {
        if (isActive && !hasSelectedThemeRef.current &&
          (storedMode === 'dark' || storedMode === 'light' || storedMode === 'system')) {
          setThemeModeState(storedMode);
        }
      })
      .catch((error) => log.warn('theme.restore.failed', { message: 'Theme could not be restored.', error }));
    return () => { isActive = false; };
  }, []);

  const setThemeMode = useCallback((mode: ThemeMode) => {
    hasSelectedThemeRef.current = true;
    log.info('theme.changed', {
      message: 'Theme changed.',
      context: { themeMode: mode }
    });
    setThemeModeState(mode);
    storageWriteRef.current = storageWriteRef.current
      .then(() => AsyncStorage.setItem(THEME_MODE_KEY, mode))
      .catch((error) => log.warn('theme.save.failed', { message: 'Theme could not be saved.', error }));
  }, []);

  const resolvedColorScheme: 'dark' | 'light' =
    themeMode === 'system'
      ? deviceColorScheme === 'light'
        ? 'light'
        : 'dark'
      : themeMode;

  const toggleTheme = useCallback(() => {
    setThemeMode(resolvedColorScheme === 'dark' ? 'light' : 'dark');
  }, [resolvedColorScheme, setThemeMode]);

  const value = useMemo<ThemeContextType>(() => ({
    colorScheme: resolvedColorScheme,
    themeMode,
    setThemeMode,
    toggleTheme,
  }), [resolvedColorScheme, themeMode, setThemeMode, toggleTheme]);

  return (
    <ThemeContext.Provider value={value}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useAppTheme(): ThemeContextType {
  return useContext(ThemeContext);
}
