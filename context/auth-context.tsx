/**
 * Lucrari Authentication Context & Provider
 * 
 * Manages the client-side lifecycle of the Supabase Anonymous Authentication:
 * - Bootstraps anonymous session invisibly on app startup.
 * - Exposes session, user, isAuthReady, retryAuth, and resetAccount functionality.
 * - Subscribes to auth state changes to synchronize state reactively.
 * - Listens to AppState changes to handle token auto-refresh cleanly.
 */

import React, { createContext, useContext, useEffect, useState, useCallback, useRef, useMemo } from 'react';
import { AppState, AppStateStatus } from 'react-native';
import type { Session, User } from '@supabase/supabase-js';
import {
  ensureAnonymousSession,
  onAuthStateChange,
  sanitizeAuthError,
  rememberUser,
} from '@/services/auth/auth-service';
import { resetMyInvestments } from '@/services/portfolio/portfolio-service';
import { getSupabaseClient } from '@/services/supabase/client';
import { useNetworkStatus } from '@/context/network-context';
import { setOfflineCacheOwner } from '@/services/offline-cache';
import { clearAnalysisReportCache } from '@/services/analysis/analysis-report-cache';
import { clearCalendarCache } from '@/services/calendar/calendar-service';
import { clearPortfolioActivityCache } from '@/services/portfolio/portfolio-activity-service';
import { clearPortfolioChartCache } from '@/hooks/use-portfolio-chart';
import { clearWatchlistCache } from '@/services/watchlist/watchlist-service';
import { clearOwnershipCache } from '@/services/portfolio/portfolio-ownership-service';
import { createScopedLogger } from '@/utils/logger';

const log = createScopedLogger('AuthContext');

export interface AuthContextValue {
  user: User | null;
  session: Session | null;
  userId: string | null;
  isAuthenticated: boolean;
  isAuthReady: boolean;
  isLoading: boolean;
  error: string | null;
  retryAuth: () => Promise<void>;
  resetAccount: (clientRequestId: string) => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const { isOffline } = useNetworkStatus();
  const isOfflineRef = useRef(isOffline);
  isOfflineRef.current = isOffline;
  const previousUserRef = useRef<string | null>(null);
  const offlineIdentityRef = useRef(false);
  const [session, setSession] = useState<Session | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [isAuthReady, setIsAuthReady] = useState<boolean>(false);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const isMountedRef = useRef(true);

  // Bootstrap function to ensure anonymous session
  const bootstrapAuth = useCallback(async (forceNew = false) => {
    setIsLoading(true);
    setError(null);

    try {
      const result = await ensureAnonymousSession({ forceNew });

      if (!isMountedRef.current) return;
      // Child data effects may run before the provider's owner-change effect.
      // Make the cache available before publishing auth readiness.
      await setOfflineCacheOwner(result.user?.id ?? null);
      if (!isMountedRef.current) return;
      offlineIdentityRef.current = Boolean(result.user && !result.session && result.error);

      if (result.user) {
        setUser(result.user);
        setSession(result.session);
      }
      if (result.error) {
        setError(result.error);
        log.warn('auth.bootstrap.failed', {
          message: 'Auth bootstrap failed.',
          error: result.error
        });
      } else {
        setSession(result.session);
        setUser(result.user);
        setError(null);

      }
    } catch (err) {
      if (!isMountedRef.current) return;
      const sanitized = sanitizeAuthError(err);
      setError(sanitized);
      log.error('auth.bootstrap.exception', {
        message: 'Auth bootstrap exception.',
        error: sanitized
      });
    } finally {
      if (isMountedRef.current) {
        setIsLoading(false);
        setIsAuthReady(true);
      }
    }
  }, []);

  useEffect(() => {
    isMountedRef.current = true;

    // 1. Initial anonymous session bootstrap
    bootstrapAuth();

    // 2. Auth State Change Listener (token refresh, sign-in, etc.)
    const { unsubscribe } = onAuthStateChange((event, newSession) => {
      if (!isMountedRef.current) return;

      log.debug('auth.state.changed', {
        message: 'Auth state changed.',
        context: { event, hasSession: Boolean(newSession) }
      });
      if (event === 'INITIAL_SESSION' && !newSession && (isOfflineRef.current || offlineIdentityRef.current)) return;
      if (newSession || event === 'SIGNED_OUT') offlineIdentityRef.current = false;
      if (newSession?.user) void rememberUser(newSession.user.id);
      if (event === 'SIGNED_OUT') void rememberUser(null);
      setSession(newSession);
      setUser(newSession?.user ?? null);
      if (newSession) {
        setError(null);
      }
    });

    // 3. React Native AppState Listener for Token Auto-Refresh
    const appStateSubscription = AppState.addEventListener('change', (nextAppState: AppStateStatus) => {
      try {
        const client = getSupabaseClient();
        if (nextAppState === 'active') {
          client.auth.startAutoRefresh();
        } else if (nextAppState === 'background') {
          client.auth.stopAutoRefresh();
        }
      } catch {
        // Safe fallback in test/Node environments where startAutoRefresh might be noop
      }
    });

    return () => {
      isMountedRef.current = false;
      unsubscribe();
      appStateSubscription.remove();
    };
  }, [bootstrapAuth]);

  useEffect(() => {
    if (!isAuthReady) return;
    const next = user?.id ?? null;
    const previous = previousUserRef.current;
    previousUserRef.current = next;
    void setOfflineCacheOwner(next);
    if (previous && previous !== next) {
      void clearAnalysisReportCache();
      clearWatchlistCache();
      clearOwnershipCache();
      clearCalendarCache();
      clearPortfolioActivityCache();
      clearPortfolioChartCache();
    }
  }, [isAuthReady, user?.id]);

  const retryAuth = useCallback(async () => {
    log.info('auth.retry.started', {
      message: 'Auth retry started.'
    });
    await bootstrapAuth(false);
  }, [bootstrapAuth]);

  // Atomically clears investment ledgers using reset_my_investments RPC while preserving user session
  const resetAccount = useCallback(async (clientRequestId: string) => {
    setIsLoading(true);
    setError(null);

    try {
      log.info('portfolio.reset.started', {
        message: 'Portfolio reset started.',
        context: { clientRequestId }
      });
      await resetMyInvestments({ clientRequestId });
      log.info('portfolio.reset.completed', {
        message: 'Portfolio reset completed.'
      });
    } catch (err) {
      if (!isMountedRef.current) return;
      const sanitized = sanitizeAuthError(err);
      setError(sanitized);
      log.error('portfolio.reset.failed', {
        message: 'Portfolio reset failed.',
        error: sanitized
      });
      throw err;
    } finally {
      if (isMountedRef.current) {
        setIsLoading(false);
      }
    }
  }, []);

  const contextValue = useMemo<AuthContextValue>(() => ({
    user,
    session,
    userId: user?.id ?? null,
    isAuthenticated: Boolean(session && user),
    isAuthReady,
    isLoading,
    error,
    retryAuth,
    resetAccount,
  }), [user, session, isAuthReady, isLoading, error, retryAuth, resetAccount]);

  return <AuthContext.Provider value={contextValue}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth() must be used within an <AuthProvider>');
  }
  return context;
}
