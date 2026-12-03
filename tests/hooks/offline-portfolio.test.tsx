import AsyncStorage from '@react-native-async-storage/async-storage';
import { renderHook, waitFor } from '@testing-library/react-native';
import { useAuth } from '@/context/auth-context';
import { useNetworkStatus } from '@/context/network-context';
import { usePortfolio } from '@/hooks/use-portfolio';
import { ensureAnonymousSession } from '@/services/auth/auth-service';
import { ensureDefaultPortfolio, fetchPortfolioDataCombined, subscribePortfolioChanges } from '@/services/portfolio/portfolio-service';
import { readOfflineCache, setOfflineCacheOwner, writeOfflineCache } from '@/services/offline-cache';
import type { Portfolio, PortfolioPosition } from '@/types/database';

jest.mock('@/context/auth-context', () => ({ useAuth: jest.fn() }));
jest.mock('@/context/network-context', () => ({ useNetworkStatus: jest.fn() }));
jest.mock('@/services/auth/auth-service', () => ({ ensureAnonymousSession: jest.fn() }));
jest.mock('@/services/portfolio/portfolio-service', () => ({
  ensureDefaultPortfolio: jest.fn(), fetchPortfolioDataCombined: jest.fn(), subscribePortfolioChanges: jest.fn(() => jest.fn()),
}));
const portfolio = { id: 'portfolio-a', user_id: 'alice' } as Portfolio;
const position = { instrument_id: 'asset-a', symbol: 'AAPL' } as PortfolioPosition;
const data = { positions: [position], cash: null, realizedPnl: null, fxRateInfo: { rate: 1, isStale: false } };

beforeEach(async () => {
  await AsyncStorage.clear();
  await setOfflineCacheOwner('alice');
  jest.mocked(useAuth).mockReturnValue({ user: { id: 'alice' }, isAuthReady: true } as ReturnType<typeof useAuth>);
  jest.mocked(useNetworkStatus).mockReturnValue({ isOffline: true } as ReturnType<typeof useNetworkStatus>);
  jest.mocked(ensureAnonymousSession).mockResolvedValue({ user: { id: 'alice' } } as Awaited<ReturnType<typeof ensureAnonymousSession>>);
  jest.mocked(ensureDefaultPortfolio).mockResolvedValue(portfolio);
  jest.mocked(fetchPortfolioDataCombined).mockResolvedValue(data as unknown as Awaited<ReturnType<typeof fetchPortfolioDataCombined>>);
  jest.mocked(subscribePortfolioChanges).mockReturnValue(jest.fn());
  jest.clearAllMocks();
});

it('restores a successful portfolio snapshot without requesting or mutating the server', async () => {
  await writeOfflineCache('alice', 'portfolio', { portfolio, ...data });
  const hook = renderHook(() => usePortfolio());
  await waitFor(() => expect(hook.result.current.isLoading).toBe(false));
  expect(hook.result.current.positions).toEqual([position]);
  expect(hook.result.current.isStale).toBe(true);
  expect(hook.result.current.lastFetchedTimestamp).toBeGreaterThan(0);
  expect(fetchPortfolioDataCombined).not.toHaveBeenCalled();
  await expect(hook.result.current.updateCash(1, 0)).rejects.toThrow('internet bağlantısı');
  await expect(hook.result.current.addTransaction({ instrumentId: 'asset-a' } as Parameters<typeof hook.result.current.addTransaction>[0])).rejects.toThrow('internet bağlantısı');
  expect((await readOfflineCache('alice', 'portfolio'))?.data).toBeTruthy();
});
