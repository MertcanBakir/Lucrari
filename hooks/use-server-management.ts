import { haptics } from '@/services/feedback/haptics';
import { logger } from '@/utils/logger';
import { useNetworkStatus } from '@/context/network-context';
import { useIsFocused } from '@react-navigation/native';
import { createContext, createElement, useContext, useLayoutEffect, type PropsWithChildren, useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { useAuth } from '@/context/auth-context';
import { checkAnalysisHealth, fetchAgentHealth, isAnalysisApiError } from '@/services/analysis/analysis-service';
import type { AgentHealthReport } from '@/types/agent-health';
import { requestServerManagement, ServerManagementError, type ServerAction, type ServerState } from '@/services/analysis/server-management-service';

export const SERVER_TRANSITION_TIMEOUT_MS = 5 * 60_000;
const POLL_MS = 5_000;
const RUNNING_POLL_MS = 60_000;
export type ApiHealthState = 'checking' | 'online' | 'unreachable' | 'forbidden' | 'unauthorized' | 'error';
type Snapshot = { versionChecked?: boolean; version: string | null; userId: string; state: ServerState | null; apiReady: boolean; error: string | null; denied: boolean;
  managementErrorStatus: number | null; report: AgentHealthReport | null; healthStatus: ApiHealthState; apiMessage: string | null; checkedAt: Date | null };
const emptyHealth = { version: null, managementErrorStatus: null, report: null, healthStatus: 'checking' as ApiHealthState, apiMessage: null, checkedAt: null };

type Mode = 'idle' | 'menu' | 'agent' | 'detail' | 'fallback';
type Controller = ReturnType<typeof useController>;
const ServerContext = createContext<{
  server: Controller;
  setMode: React.Dispatch<React.SetStateAction<Mode>>;
} | null>(null);

export function ServerManagementProvider({ children }: PropsWithChildren) {
  const [mode, setMode] = useState<Mode>('idle');
  const server = useController(mode, true);
  return createElement(ServerContext.Provider, { value: { server, setMode } }, children);
}

export function useServerManagement(monitor = false, allowPublicHealthFallback = false, pollRunning = false) {
  const shared = useContext(ServerContext);
  const focused = useIsFocused();
  const mode = monitor ? 'detail' : pollRunning ? 'agent' : allowPublicHealthFallback ? 'fallback' : 'menu';
  const setMode = shared?.setMode;
  useLayoutEffect(() => {
    if (!focused || !setMode) return;
    setMode(mode);
    return () => setMode(previous => previous === mode ? 'idle' : previous);
  }, [focused, mode, setMode]);
  const local = useController(mode, !shared && focused, !!shared);
  const server = shared?.server ?? local;
  const { changeState: applyAction } = server;
  const canAct = useRef(false);
  useLayoutEffect(() => {
    canAct.current = focused;
    return () => { canAct.current = false; };
  }, [focused]);
  const changeState = useCallback((action: 'start' | 'stop') => {
    if (canAct.current) return applyAction(action);
  }, [applyAction]);
  return { ...server, changeState, report: monitor && focused ? server.report : null };
}

async function timed<T>(endpoint: string, operation: () => Promise<T>) {
  const start = Date.now();
  try {
    return await operation();
  } finally {
    if (__DEV__) logger.debug('Agent', 'health.duration', {
      message: 'Agent request duration', context: { endpoint, durationMs: Date.now() - start },
    });
  }
}

function useController(mode: Mode, focused: boolean, disabled = false) {
  const monitor = mode === 'detail';
  const currentMode = useRef(mode);
  currentMode.current = mode;
  const { userId, isAuthReady } = useAuth();
  const { isOffline } = useNetworkStatus();
  const [active, setActive] = useState(AppState.currentState === 'active');
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [busy, setBusy] = useState(false);
  const current = useRef<AbortController | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const deadline = useRef(0);
  const lifecycle = useRef({ userId, enabled: false });
  lifecycle.current = { userId, enabled: focused && active && isAuthReady && !isOffline };
  const visible = snapshot?.userId === userId ? snapshot : null;

  useEffect(() => {
    if (disabled) return;
    const subscription = AppState.addEventListener('change', state => setActive(state === 'active'));
    return () => subscription.remove();
  }, [disabled]);

  const request = useCallback(async (action: ServerAction = 'status') => {
    if (isOffline || !userId || !isAuthReady || !focused || !active || lifecycle.current.userId !== userId || !lifecycle.current.enabled || current.current) return;
    if (timer.current) clearTimeout(timer.current);
    const controller = new AbortController();
    current.current = controller;
    const probe = () => timed('/healthz', () => checkAnalysisHealth(controller.signal));
    const fallback = () => probe().catch(() => ({ apiReady: false, version: null }));
    setBusy(true);
    try {
      if (action !== 'status') void haptics.play('critical');
      const state = await timed(action, () => requestServerManagement(action, userId, controller.signal));
      if (controller.signal.aborted) return;
      // Acknowledge the management command, not the later API readiness probe.
      if (action !== 'status') void haptics.outcome(true);
      // EC2 truth gates every health request; health failures never change EC2 state.
      setSnapshot(previous => previous?.userId === userId && previous.state === 'running' && state === 'running'
        ? { ...previous, error: null, denied: false, managementErrorStatus: null }
        : { userId, state, apiReady: false, error: null, denied: false, ...emptyHealth });
      let apiReady = false;
      let version: string | null = null;
      let report: AgentHealthReport | null = null;
      let healthStatus: ApiHealthState = 'checking';
      let apiMessage: string | null = null;
      if (state === 'running') {
        try {
          if (monitor) {
            report = await timed('/healthz resources', () => fetchAgentHealth(userId, controller.signal));
            apiReady = true;
            version = report.version;
          } else {
            ({ apiReady, version } = await probe());
          }
          healthStatus = apiReady ? 'online' : 'unreachable';
        } catch (error) {
          healthStatus = isAnalysisApiError(error) && error.status === 403 ? 'forbidden'
            : isAnalysisApiError(error) && (error.status === 401 || error.code === 'ANALYSIS_AUTH_REQUIRED') ? 'unauthorized'
            : 'unreachable';
          // Resource permissions do not determine public API availability.
          if (monitor && !controller.signal.aborted && (healthStatus === 'forbidden' || healthStatus === 'unauthorized')) {
            ({ apiReady, version } = await fallback());
          }
        }
        if (!apiReady) apiMessage = 'API’ye henüz ulaşılamıyor';
      }
      if (controller.signal.aborted) return;
      const transitioning = state === 'pending' || state === 'stopping' || (state === 'running' && !apiReady);
      if (transitioning && deadline.current === 0) deadline.current = Date.now() + SERVER_TRANSITION_TIMEOUT_MS;
      if (!transitioning) deadline.current = 0;
      const expired = transitioning && Date.now() >= deadline.current;
      const checkedAt = new Date();
      setSnapshot(previous => {
        const continuous = action === 'status' && state === 'running' && apiReady &&
          previous?.userId === userId && previous.state === 'running' && previous.apiReady;
        return {
          userId, state, apiReady, report, managementErrorStatus: null, healthStatus, apiMessage, checkedAt, denied: false,
          version: version ?? (continuous && !monitor ? previous.version : null),
          versionChecked: monitor || (continuous && previous.versionChecked),
          error: expired ? 'Geçiş henüz tamamlanmadı. Durumu yeniden kontrol edin.' : null,
        };
      });
    } catch (error) {
      if (controller.signal.aborted) return;
      if (action !== 'status') void haptics.outcome(false);
      const denied = error instanceof ServerManagementError && error.status === 403;
      if (denied && (currentMode.current === 'agent' || currentMode.current === 'fallback')) {
        const { apiReady, version } = await fallback();
        if (controller.signal.aborted) return;
        setSnapshot({
          userId, state: null, apiReady, version, denied: true, error: null,
          managementErrorStatus: 403, report: null,
          healthStatus: apiReady ? 'online' : 'unreachable',
          apiMessage: apiReady ? null : 'API’ye henüz ulaşılamıyor',
          checkedAt: new Date(),
        });
        return;
      }
      setSnapshot(previous => ({
        ...emptyHealth, managementErrorStatus: error instanceof ServerManagementError ? error.status : null,
        userId, state: previous?.userId === userId ? previous.state : null,
        apiReady: false, denied: denied || (previous?.userId === userId && previous.denied),
        error: error instanceof ServerManagementError ? error.message : 'Sunucu durumu alınamadı. Yeniden deneyin.',
      }));
    } finally {
      if (current.current === controller) { current.current = null; setBusy(false); }
    }
  }, [userId, isAuthReady, focused, active, monitor, isOffline]);

  const refresh = useCallback(() => {
    deadline.current = Date.now() + SERVER_TRANSITION_TIMEOUT_MS;
    return request('status');
  }, [request]);

  const changeState = useCallback((action: 'start' | 'stop') => {
    // A synchronous in-flight guard prevents double taps before React rerenders.
    if (current.current || !visible || visible.denied || visible.error ||
        (action === 'start' ? visible.state !== 'stopped' : visible.state !== 'running')) return;
    deadline.current = Date.now() + SERVER_TRANSITION_TIMEOUT_MS;
    // Leaving detail can cancel the response after the server accepted the action.
    setSnapshot(previous => previous ? { ...previous, checkedAt: null, report: null } : null);
    return request(action);
  }, [request, visible]);

  const wasEnabled = useRef(false);
  const latest = useRef(visible);
  latest.current = visible;
  const enabled = focused && active && isAuthReady && !!userId && !isOffline;

  // Public checks survive navigation between startup, menu and Agent.
  // Resource requests belong exclusively to the focused detail screen.
  useEffect(() => {
    setSnapshot(previous => {
      if (!isAuthReady || previous?.userId !== userId) return null;
      return previous?.report ? { ...previous, report: null } : previous;
    });
    setBusy(false);
    return () => {
      current.current?.abort();
      current.current = null;
      deadline.current = 0;
    };
  }, [request, userId, isAuthReady]);

  useEffect(() => {
    const resumed = !wasEnabled.current;
    wasEnabled.current = enabled;
    if (!enabled || current.current) return;
    const last = latest.current;
    const age = last?.checkedAt ? Date.now() - last.checkedAt.getTime() : Infinity;
    const stable = last?.state === 'stopped' || (last?.state === 'running' && last.apiReady && last.healthStatus === 'online');
    if (resumed || monitor || !stable || last?.error || age >= RUNNING_POLL_MS || age < 0) {
      if (mode !== 'idle' || !last) void refresh();
    }
  }, [enabled, mode, monitor, refresh]);

  useEffect(() => {
    if (!enabled || busy || current.current || !visible?.checkedAt || visible.error || mode === 'idle') return;
    const transitioning = visible.state === 'pending' || visible.state === 'stopping' ||
      (visible.state === 'running' && !visible.apiReady);
    const interval = transitioning ? POLL_MS : visible.state !== 'running' ? null
      : monitor ? 12_000 : mode === 'agent' ? RUNNING_POLL_MS : null;
    if (interval === null) return;
    const elapsed = Math.max(0, Date.now() - visible.checkedAt.getTime());
    timer.current = setTimeout(() => { void request(); }, Math.max(0, interval - elapsed));
    return () => { if (timer.current) clearTimeout(timer.current); };
  }, [enabled, busy, visible, mode, monitor, request]);

  // A public probe may omit the version. Never gate analysis on this optional lookup.
  const needsVersion = enabled && mode === 'agent' && visible?.state === 'running' &&
    visible.apiReady && !visible.version && !visible.versionChecked;
  useEffect(() => {
    if (!needsVersion || !userId || busy || current.current) return;
    const controller = new AbortController();
    const { signal } = controller;
    void timed('/healthz version', () => fetchAgentHealth(userId, signal))
      .then(report => report.version, () => null)
      .then(version => {
        if (signal.aborted) return;
        setSnapshot(previous => {
          if (previous?.userId !== userId || previous.state !== 'running' || !previous.apiReady || previous.version) return previous;
          return { ...previous, version, versionChecked: true };
        });
      });
    return () => controller.abort();
  }, [needsVersion, userId, busy]);

  return { state: visible?.state ?? null, apiReady: visible?.apiReady ?? false,
    error: visible?.error ?? null, denied: visible?.denied ?? false,
    managementErrorStatus: visible?.managementErrorStatus ?? null,
    version: enabled && visible?.apiReady ? visible.version : null,
    report: enabled && monitor ? visible?.report ?? null : null, healthStatus: visible?.healthStatus ?? 'checking',
    apiMessage: visible?.apiMessage ?? null, checkedAt: visible?.checkedAt ?? null,
    hasSession: !!userId && isAuthReady, busy, refresh, changeState };
}
