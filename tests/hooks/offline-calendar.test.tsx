import AsyncStorage from '@react-native-async-storage/async-storage';
import { renderHook, waitFor } from '@testing-library/react-native';
import { useAuth } from '@/context/auth-context';
import { useNetworkStatus } from '@/context/network-context';
import { useMonthlyCalendar } from '@/hooks/use-monthly-calendar';
import { fetchMonthlyCalendarEvents } from '@/services/calendar/calendar-service';
import { setOfflineCacheOwner, writeOfflineCache } from '@/services/offline-cache';

jest.mock('@/context/auth-context', () => ({ useAuth: jest.fn() }));
jest.mock('@/context/network-context', () => ({ useNetworkStatus: jest.fn() }));
jest.mock('@/services/calendar/calendar-service', () => ({ fetchMonthlyCalendarEvents: jest.fn() }));

beforeEach(async () => {
  await AsyncStorage.clear();
  await setOfflineCacheOwner('alice');
  jest.mocked(useAuth).mockReturnValue({ userId: 'alice' } as ReturnType<typeof useAuth>);
  jest.mocked(useNetworkStatus).mockReturnValue({ isOffline: true } as ReturnType<typeof useNetworkStatus>);
  jest.clearAllMocks();
});

it('loads the saved month without contacting the server, scoped to the current user', async () => {
  const month = { year: 2026, month: 11, eventsByDate: {}, dayIndicators: {} };
  await writeOfflineCache('alice', 'calendar', month, 'alice:2026-11');
  const hook = renderHook(() => useMonthlyCalendar(2026, 11));
  await waitFor(() => expect(hook.result.current.isLoading).toBe(false));
  expect(hook.result.current.data).toEqual(month);
  expect(hook.result.current.lastSyncedAt).toBeTruthy();
  expect(fetchMonthlyCalendarEvents).not.toHaveBeenCalled();
  hook.unmount();
  await setOfflineCacheOwner('bob');
  jest.mocked(useAuth).mockReturnValue({ userId: 'bob' } as ReturnType<typeof useAuth>);
  const other = renderHook(() => useMonthlyCalendar(2026, 11));
  await waitFor(() => expect(other.result.current.isLoading).toBe(false));
  expect(other.result.current.data).toBeNull();
});

it('refreshes the visible month when internet returns', async () => {
  const month = { year: 2026, month: 11, eventsByDate: {}, dayIndicators: {} };
  await writeOfflineCache('alice', 'calendar', month, 'alice:2026-11');
  const hook = renderHook(() => useMonthlyCalendar(2026, 11));
  await waitFor(() => expect(hook.result.current.hasLoadedSuccessfully).toBe(true));
  jest.mocked(useNetworkStatus).mockReturnValue({ isOffline: false } as ReturnType<typeof useNetworkStatus>);
  jest.mocked(fetchMonthlyCalendarEvents).mockResolvedValue(month);
  hook.rerender(undefined);
  await waitFor(() => expect(fetchMonthlyCalendarEvents).toHaveBeenCalledWith(2026, 11, expect.any(Object)));
  await waitFor(() => expect(hook.result.current.isStale).toBe(false));
});
