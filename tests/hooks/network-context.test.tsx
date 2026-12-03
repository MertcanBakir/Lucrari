import { act, renderHook, waitFor } from '@testing-library/react-native';
import { Platform } from 'react-native';
import * as Network from 'expo-network';
import { NetworkProvider, useNetworkStatus } from '@/context/network-context';

const wrapper = ({ children }: React.PropsWithChildren) => <NetworkProvider>{children}</NetworkProvider>;
const originalPlatformOS = Object.getOwnPropertyDescriptor(Platform, 'OS');

afterEach(() => {
  jest.restoreAllMocks();
  if (originalPlatformOS) Object.defineProperty(Platform, 'OS', originalPlatformOS);
});

it('reads native connectivity and tracks subsequent network changes', async () => {
  jest.replaceProperty(Platform, 'OS', 'ios');
  jest.mocked(Network.getNetworkStateAsync).mockResolvedValue({ isConnected: true, isInternetReachable: true } as Network.NetworkState);
  let listener: ((state: Network.NetworkState) => void) | undefined;
  const remove = jest.fn();
  jest.mocked(Network.addNetworkStateListener).mockImplementation((callback) => {
    listener = callback;
    return { remove } as never;
  });
  const { result, unmount } = renderHook(() => useNetworkStatus(), { wrapper });
  await waitFor(() => expect(result.current.isConnected).toBe(true));
  act(() => listener?.({ isConnected: false, isInternetReachable: false } as Network.NetworkState));
  expect(result.current.isOffline).toBe(true);
  unmount();
  expect(remove).toHaveBeenCalledTimes(1);
});

it('uses browser online state and responds to online/offline events', async () => {
  Object.defineProperty(Platform, 'OS', { configurable: true, value: 'web' });
  expect(Platform.OS).toBe('web');
  const handlers = new Map<string, EventListener>();
  const browserWindow = {
    navigator: { onLine: false },
    addEventListener: jest.fn((type: string, handler: EventListener) => handlers.set(type, handler)),
    removeEventListener: jest.fn((type: string) => handlers.delete(type)),
  };
  const previousWindow = global.window;
  const previousNavigator = global.navigator;
  Object.defineProperty(global, 'window', { configurable: true, value: browserWindow });
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: browserWindow.navigator });
  expect(navigator.onLine).toBe(false);
  const { result, unmount } = renderHook(() => useNetworkStatus(), { wrapper });
  await waitFor(() => expect(result.current.isOffline).toBe(true));
  act(() => handlers.get('online')?.(new Event('online')));
  expect(result.current.isOffline).toBe(false);
  act(() => handlers.get('offline')?.(new Event('offline')));
  expect(result.current.isOffline).toBe(true);
  unmount();
  Object.defineProperty(global, 'window', { configurable: true, value: previousWindow });
  Object.defineProperty(global, 'navigator', { configurable: true, value: previousNavigator });
});

it('defaults to unknown connectivity when native lookup fails', async () => {
  jest.replaceProperty(Platform, 'OS', 'android');
  jest.mocked(Network.getNetworkStateAsync).mockRejectedValueOnce(new Error('unavailable'));
  const { result } = renderHook(() => useNetworkStatus(), { wrapper });
  await waitFor(() => expect(Network.getNetworkStateAsync).toHaveBeenCalled());
  expect(result.current.isConnected).toBeNull();
  expect(result.current.isInternetReachable).toBeNull();
  expect(result.current.isOffline).toBe(false);
});
