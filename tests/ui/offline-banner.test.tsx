import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import * as Network from 'expo-network';
import { NetworkProvider } from '@/context/network-context';
import { OfflineBanner } from '@/components/feedback/offline-banner';

it('shows the offline action and disappears when connectivity returns', async () => {
  let listener: ((state: { isConnected: boolean; isInternetReachable: boolean }) => void) | undefined;
  jest.mocked(Network.getNetworkStateAsync).mockResolvedValue({ isConnected: false, isInternetReachable: false });
  jest.mocked(Network.addNetworkStateListener).mockImplementation((callback) => {
    listener = callback; return { remove: jest.fn() } as ReturnType<typeof Network.addNetworkStateListener>;
  });
  render(<NetworkProvider><OfflineBanner /></NetworkProvider>);
  await waitFor(() => expect(screen.getByText(/Çevrimdışı mod/)).toBeTruthy());
  jest.mocked(Network.getNetworkStateAsync).mockResolvedValue({ isConnected: true, isInternetReachable: true });
  fireEvent.press(screen.getByText('Tekrar Dene'));
  await waitFor(() => expect(screen.queryByText(/Çevrimdışı mod/)).toBeNull());
  act(() => listener?.({ isConnected: false, isInternetReachable: false }));
  expect(screen.getByText(/Çevrimdışı mod/)).toBeTruthy();
  act(() => listener?.({ isConnected: true, isInternetReachable: true }));
  expect(screen.queryByText(/Çevrimdışı mod/)).toBeNull();
});
