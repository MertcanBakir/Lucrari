/**
 * Custom Hook for Monthly Calendar Events
 * 
 * Fetches, caches, and provides earnings and economic calendar events
 * with lifecycle management, unmount cleanup, date selectors, explicit
 * hasLoadedSuccessfully status, and render-time month scoping (zero-frame leakage on month switches).
 */

import { useAuth } from '@/context/auth-context';
import { useNetworkStatus } from '@/context/network-context';
import { readOfflineCache, writeOfflineCache } from '@/services/offline-cache';
import { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import {
  fetchMonthlyCalendarEvents,
  MonthlyCalendarData,
  CalendarEventItem,
  DayIndicator,
} from '@/services/calendar/calendar-service';
import { formatDateKey } from '@/utils/calendar-utils';
import {
  resolveMonthScopedCalendarState,
  shouldAcceptMonthlyCalendarResult,
  type MonthScopedCalendarRawState,
} from '@/utils/calendar-event-filter';
import { createScopedLogger } from '@/utils/logger';

const log = createScopedLogger('useMonthlyCalendar');

export interface UseMonthlyCalendarResult {
  data: MonthlyCalendarData | null;
  dayIndicators: Record<string, DayIndicator>;
  eventsByDate: Record<string, CalendarEventItem[]>;
  isLoading: boolean;
  error: string | null;
  hasLoadedSuccessfully: boolean;
  isStale?: boolean;
  lastSyncedAt?: string | null;
  refetch: () => Promise<void>;
  getEventsForDate: (date: Date) => CalendarEventItem[];
}

export function useMonthlyCalendar(year: number, month: number, timeZone?: string): UseMonthlyCalendarResult {
  const { userId } = useAuth();
  const { isOffline } = useNetworkStatus();
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const currentUserRef = useRef(userId); currentUserRef.current = userId;
  const currentMonthKey = `${userId ?? 'none'}:${year}-${month}${timeZone ? `/${timeZone}` : ''}`;
  const currentMonthKeyRef = useRef<string>(currentMonthKey);
  currentMonthKeyRef.current = currentMonthKey;

  const [rawState, setRawState] = useState<MonthScopedCalendarRawState>(() => ({
    monthKey: currentMonthKey,
    data: null,
    isLoading: true,
    error: null,
    hasLoadedSuccessfully: false,
  }));

  const abortControllerRef = useRef<AbortController | null>(null);

  // Sync internal state with month change in effect
  useEffect(() => {
    setRawState((prev) => {
      if (prev.monthKey === currentMonthKey) return prev;
      return {
        monthKey: currentMonthKey,
        data: null,
        isLoading: true,
        error: null,
        hasLoadedSuccessfully: false,
      };
    });
  }, [currentMonthKey]);

  const loadData = useCallback(async (forceRefresh = false) => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }
    const controller = new AbortController();
    abortControllerRef.current = controller;

    const targetMonthKey = currentMonthKey;
    log.debug('calendar.month.selected', {
      message: 'Calendar month selected.',
      context: { year, month }
    });

    setRawState((prev) => ({
      ...prev,
      monthKey: targetMonthKey,
      isLoading: true,
      error: null,
    }));

    try {
      if (!userId) throw new Error('Oturum bilgisi bulunamadı.');
      if (isOffline) throw new Error('İnternet bağlantısı yok');
      const result = await fetchMonthlyCalendarEvents(year, month, {
        forceRefresh,
        ...(timeZone ? { timeZone } : {}),
        signal: controller.signal,
      });

      // Validate result against active target month
      if (
        shouldAcceptMonthlyCalendarResult({
          isAborted: controller.signal.aborted,
          activeMonthKey: targetMonthKey,
          currentMonthKey: currentMonthKeyRef.current,
          resultYear: result.year,
          resultMonth: result.month,
          targetYear: year,
          targetMonth: month,
        })
      ) {
        void writeOfflineCache(userId, 'calendar', result, targetMonthKey);
        setLastSyncedAt(new Date().toISOString());
        setRawState({
          monthKey: targetMonthKey,
          data: result,
          hasLoadedSuccessfully: true,
          isLoading: false,
          error: null,
        });
      } else {
        log.warn('calendar.response.discarded', {
          message: 'Calendar response discarded.',
          context: { targetMonthKey, currentMonthKey: currentMonthKeyRef.current, resultYear: result.year, resultMonth: result.month }
        });
      }
    } catch (err: unknown) {
      if (!controller.signal.aborted && currentMonthKeyRef.current === targetMonthKey) {
        const errorMsg = err instanceof Error ? err.message : 'Takvim verileri yüklenemedi';
        log.warn('calendar.load.failed', {
          message: 'Calendar load failed.',
          error: err
        });
        const cached = userId ? await readOfflineCache<MonthlyCalendarData>(userId, 'calendar', targetMonthKey) : null;
        if (controller.signal.aborted || currentMonthKeyRef.current !== targetMonthKey || currentUserRef.current !== userId) return;
        setLastSyncedAt(cached?.lastSyncedAt ?? null);
        setRawState((prev) => ({
          ...prev, monthKey: targetMonthKey, data: cached?.data ?? prev.data,
          hasLoadedSuccessfully: Boolean(cached) || prev.hasLoadedSuccessfully, isLoading: false, error: cached ? null : errorMsg,
        }));
      }
    }
  }, [year, month, currentMonthKey, timeZone, userId, isOffline]);

  useEffect(() => {
    loadData(false);

    return () => {
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
    };
  }, [loadData]);

  const refetch = useCallback(async () => {
    await loadData(true);
  }, [loadData]);

  // Compute render-time scoped state
  const scopedState = useMemo(() => {
    return resolveMonthScopedCalendarState({
      rawState,
      currentYear: year,
      currentMonth: month,
      scopeKey: currentMonthKey,
    });
  }, [rawState, year, month, currentMonthKey]);

  const getEventsForDate = useCallback(
    (date: Date): CalendarEventItem[] => {
      const key = formatDateKey(date);
      return scopedState.eventsByDate[key] || [];
    },
    [scopedState.eventsByDate]
  );

  return {
    ...scopedState,
    isStale: isOffline, lastSyncedAt,
    refetch,
    getEventsForDate,
  };
}
