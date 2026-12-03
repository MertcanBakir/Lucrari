import React from 'react';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { ThemeProvider, useAppTheme } from '@/context/theme-context';
import { deferred } from '../fixtures/helpers/deferred';

jest.unmock('@/context/theme-context');
jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn(), setItem: jest.fn(),
}));

const wrapper = ({ children }: React.PropsWithChildren) => <ThemeProvider>{children}</ThemeProvider>;

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(AsyncStorage.getItem).mockResolvedValue(null);
  jest.mocked(AsyncStorage.setItem).mockResolvedValue();
});

it('restores a saved mode and keeps the context value stable on an unrelated render', async () => {
  jest.mocked(AsyncStorage.getItem).mockResolvedValue('light');
  const hook = renderHook(() => useAppTheme(), { wrapper });
  await waitFor(() => expect(hook.result.current.themeMode).toBe('light'));
  const previous = hook.result.current;
  hook.rerender(undefined);
  expect(hook.result.current).toBe(previous);
  expect(AsyncStorage.setItem).not.toHaveBeenCalled();
});

it('keeps a user selection made while the saved mode is loading', async () => {
  const read = deferred<string | null>();
  jest.mocked(AsyncStorage.getItem).mockReturnValue(read.promise);
  const hook = renderHook(() => useAppTheme(), { wrapper });
  act(() => hook.result.current.setThemeMode('light'));
  await act(async () => read.resolve('dark'));
  expect(hook.result.current.themeMode).toBe('light');
  await waitFor(() => expect(AsyncStorage.setItem).toHaveBeenCalledWith('lucrari.themeMode', 'light'));
});

it('saves a selected mode for the next provider instance', async () => {
  const first = renderHook(() => useAppTheme(), { wrapper });
  act(() => first.result.current.setThemeMode('dark'));
  await waitFor(() => expect(AsyncStorage.setItem).toHaveBeenCalledWith('lucrari.themeMode', 'dark'));
  first.unmount();
  jest.mocked(AsyncStorage.getItem).mockResolvedValue('dark');
  const second = renderHook(() => useAppTheme(), { wrapper });
  await waitFor(() => expect(second.result.current.themeMode).toBe('dark'));
});

it('ignores an invalid saved mode', async () => {
  jest.mocked(AsyncStorage.getItem).mockResolvedValue('invalid');
  const hook = renderHook(() => useAppTheme(), { wrapper });
  await waitFor(() => expect(AsyncStorage.getItem).toHaveBeenCalled());
  expect(hook.result.current.themeMode).toBe('system');
});
