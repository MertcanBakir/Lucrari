import React from 'react';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import type { AuthChangeEvent, Session } from '@supabase/supabase-js';
import { AuthProvider, useAuth } from '@/context/auth-context';
import { ensureAnonymousSession, onAuthStateChange } from '@/services/auth/auth-service';
import { getSupabaseClient } from '@/services/supabase/client';
import { setOfflineCacheOwner } from '@/services/offline-cache';
import { useNetworkStatus } from '@/context/network-context';
import { deferred } from '../fixtures/helpers/deferred';

jest.mock('@/services/auth/auth-service', () => ({ rememberUser: jest.fn(), ensureAnonymousSession: jest.fn(), onAuthStateChange: jest.fn(), sanitizeAuthError: (error: Error) => error.message }));
jest.mock('@/services/offline-cache', () => ({ setOfflineCacheOwner: jest.fn().mockResolvedValue(undefined) }));
jest.mock('@/context/network-context', () => ({ useNetworkStatus: jest.fn() }));
jest.mock('@/services/portfolio/portfolio-service', () => ({ resetMyInvestments: jest.fn() }));
jest.mock('@/services/calendar/calendar-service', () => ({ clearCalendarCache: jest.fn() }));
jest.mock('@/services/portfolio/portfolio-activity-service', () => ({ clearPortfolioActivityCache: jest.fn() }));
jest.mock('@/hooks/use-portfolio-chart', () => ({ clearPortfolioChartCache: jest.fn() }));
jest.mock('@/services/portfolio/portfolio-ownership-service', () => ({ clearOwnershipCache: jest.fn() }));
jest.mock('@/services/watchlist/watchlist-service', () => ({ clearWatchlistCache: jest.fn() }));
jest.mock('@/services/analysis/analysis-report-cache', () => ({ clearAnalysisReportCache: jest.fn().mockResolvedValue(undefined) }));
jest.mock('@/services/supabase/client', () => ({ getSupabaseClient: jest.fn() }));
const guest = { user: { id: 'guest-a', is_anonymous: true } } as Session;
const registered = { user: { id: 'registered-b', is_anonymous: false } } as Session;
const unsubscribe = jest.fn();
let listener: (event: AuthChangeEvent, session: Session | null) => void;
const wrapper = ({ children }: React.PropsWithChildren) => <AuthProvider>{children}</AuthProvider>;
beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(useNetworkStatus).mockReturnValue({ isOffline: false } as ReturnType<typeof useNetworkStatus>);
  jest.mocked(getSupabaseClient).mockReturnValue({ auth: { startAutoRefresh: jest.fn(), stopAutoRefresh: jest.fn() } } as unknown as ReturnType<typeof getSupabaseClient>);
  jest.mocked(ensureAnonymousSession).mockResolvedValue({ session: guest, user: guest.user, isNewUser: false, error: null });
  jest.mocked(onAuthStateChange).mockImplementation(callback => { listener = callback; return { unsubscribe }; });
});

it('publishes auth readiness only after the cold-start cache owner is established', async () => {
  const ownerReady = deferred<void>();
  jest.mocked(setOfflineCacheOwner).mockImplementationOnce(() => ownerReady.promise);
  const hook = renderHook(() => useAuth(), { wrapper });
  await waitFor(() => expect(setOfflineCacheOwner).toHaveBeenCalledWith('guest-a'));
  expect(hook.result.current.isAuthReady).toBe(false);
  await act(async () => ownerReady.resolve());
  expect(hook.result.current.isAuthReady).toBe(true);
  expect(hook.result.current.userId).toBe('guest-a');
});

it('keeps auth subscriptions and bootstrap stable across network changes', async () => {
  const hook = renderHook(() => useAuth(), { wrapper });
  await waitFor(() => expect(hook.result.current.isAuthReady).toBe(true));
  jest.mocked(useNetworkStatus).mockReturnValue({ isOffline: true } as ReturnType<typeof useNetworkStatus>);
  hook.rerender(undefined);
  act(() => listener('INITIAL_SESSION', null));
  expect(hook.result.current.userId).toBe('guest-a');
  expect(ensureAnonymousSession).toHaveBeenCalledTimes(1);
  expect(onAuthStateChange).toHaveBeenCalledTimes(1);
  expect(unsubscribe).not.toHaveBeenCalled();
});

it('replaces the guest identity on sign-in and clears it on sign-out', async () => {
  const hook = renderHook(() => useAuth(), { wrapper });
  await waitFor(() => expect(hook.result.current.userId).toBe('guest-a'));
  act(() => listener('SIGNED_IN', registered));
  expect(hook.result.current.userId).toBe('registered-b');
  expect(hook.result.current.session).toBe(registered);
  act(() => listener('TOKEN_REFRESHED', registered));
  expect(hook.result.current.userId).toBe('registered-b');
  act(() => listener('SIGNED_OUT', null));
  expect(hook.result.current.userId).toBeNull();
  expect(hook.result.current.session).toBeNull();
  expect(hook.result.current.isAuthenticated).toBe(false);
  hook.unmount();
  expect(unsubscribe).toHaveBeenCalledTimes(1);
});

it('keeps the context value stable on an unrelated provider render', async () => {
  const hook = renderHook(() => useAuth(), { wrapper });
  await waitFor(() => expect(hook.result.current.userId).toBe('guest-a'));
  const previous = hook.result.current;
  hook.rerender(undefined);
  expect(hook.result.current).toBe(previous);
});

it('exposes a bootstrap failure and lets retry recover the original identity', async () => {
  jest.mocked(ensureAnonymousSession).mockResolvedValueOnce({ session: null, user: null, isNewUser: false, error: 'Oturum okunamadı' });
  const hook = renderHook(() => useAuth(), { wrapper });
  await waitFor(() => expect(hook.result.current.isAuthReady).toBe(true));
  expect(hook.result.current.error).toBe('Oturum okunamadı');
  expect(hook.result.current.isAuthenticated).toBe(false);
  await act(() => hook.result.current.retryAuth());
  expect(hook.result.current.userId).toBe('guest-a');
  expect(hook.result.current.error).toBeNull();
  expect(ensureAnonymousSession).toHaveBeenLastCalledWith({ forceNew: false });
});

it('finishes startup with a locally known user when authentication is offline', async () => {
  jest.mocked(ensureAnonymousSession).mockResolvedValueOnce({ session: null, user: { id: 'guest-a' } as Session['user'], isNewUser: false, error: 'İnternet bağlantısı yok' });
  const hook = renderHook(() => useAuth(), { wrapper });
  await waitFor(() => expect(hook.result.current.isAuthReady).toBe(true));
  expect(hook.result.current.userId).toBe('guest-a');
  expect(hook.result.current.isLoading).toBe(false);
  expect(hook.result.current.isAuthenticated).toBe(false);
  act(() => listener('INITIAL_SESSION', null));
  expect(hook.result.current.userId).toBe('guest-a');
});
