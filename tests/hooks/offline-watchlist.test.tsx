import AsyncStorage from '@react-native-async-storage/async-storage';
import { renderHook, waitFor } from '@testing-library/react-native';
import { useAuth } from '@/context/auth-context';
import { useNetworkStatus } from '@/context/network-context';
import { useWatchlist } from '@/hooks/use-watchlist';
import { fetchWatchlistPage, fetchAllWatchedInstrumentIds, getWatchlistPageSnapshot, getWatchlistMembershipSnapshot, setWatchlistItem, subscribeWatchlistChanges } from '@/services/watchlist/watchlist-service';
import { setOfflineCacheOwner, writeOfflineCache } from '@/services/offline-cache';
import type { WatchlistPageResult } from '@/types/watchlist';

jest.mock('@/context/auth-context', () => ({ useAuth: jest.fn() }));
jest.mock('@/context/network-context', () => ({ useNetworkStatus: jest.fn() }));
jest.mock('@/services/watchlist/watchlist-service', () => ({
  fetchWatchlistPage: jest.fn(), fetchAllWatchedInstrumentIds: jest.fn(), getWatchlistPageSnapshot: jest.fn(() => null),
  getWatchlistMembershipSnapshot: jest.fn(() => null), setWatchlistItem: jest.fn(),
  subscribeWatchlistChanges: jest.fn(() => jest.fn()), isInstrumentMutationPending: jest.fn(() => false),
}));

it('reads the last page and membership offline and blocks list edits', async () => {
  await AsyncStorage.clear(); await setOfflineCacheOwner('alice');
  const page: WatchlistPageResult = { userId: 'alice', items: [], totalCount: 0, limit: 20, offset: 0, timestamp: 1, isStale: false };
  await writeOfflineCache('alice', 'watchlist-page', page, '0');
  await writeOfflineCache('alice', 'watchlist-membership', ['asset-a']);
  jest.mocked(useAuth).mockReturnValue({ userId: 'alice', isAuthReady: true, retryAuth: jest.fn() } as unknown as ReturnType<typeof useAuth>);
  jest.mocked(useNetworkStatus).mockReturnValue({ isOffline: true } as ReturnType<typeof useNetworkStatus>);
  jest.mocked(getWatchlistPageSnapshot).mockReturnValue(null);
  jest.mocked(getWatchlistMembershipSnapshot).mockReturnValue(null);
  jest.mocked(subscribeWatchlistChanges).mockReturnValue(jest.fn());
  const hook = renderHook(() => useWatchlist());
  await waitFor(() => expect(hook.result.current.hasLoadedSuccessfully).toBe(true));
  expect(hook.result.current.isLoading).toBe(false);
  expect(hook.result.current.isStale).toBe(true);
  expect(fetchWatchlistPage).not.toHaveBeenCalled();
  const membership = await hook.result.current.loadMembership();
  expect(membership.instrumentIds.has('asset-a')).toBe(true);
  expect(fetchAllWatchedInstrumentIds).not.toHaveBeenCalled();
  expect(await hook.result.current.toggleWatchlistItem('asset-a', false)).toMatchObject({ success: false, error: expect.stringContaining('internet bağlantısı') });
  expect(setWatchlistItem).not.toHaveBeenCalled();
});
