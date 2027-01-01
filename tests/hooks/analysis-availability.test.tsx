import { renderHook } from '@testing-library/react-native';
import { useAnalysisAvailability } from '@/hooks/use-analysis-availability';
import { useServerManagement } from '@/hooks/use-server-management';

jest.mock('@/hooks/use-server-management', () => ({ useServerManagement: jest.fn() }));

const server = jest.mocked(useServerManagement);
const base = {
  state: 'stopped' as const, apiReady: false, error: null, denied: false,
  version: null, managementErrorStatus: null, hasSession: true, busy: false, refresh: jest.fn(),
  report: null, healthStatus: 'checking' as const, apiMessage: null, checkedAt: null,
  changeState: jest.fn(),
} as ReturnType<typeof useServerManagement>;

it('blocks stopped and pending servers without probing the analysis host', () => {
  server.mockReturnValue(base);
  const hook = renderHook(() => useAnalysisAvailability(true, true));
  expect(hook.result.current).toMatchObject({ status: 'stopped', ready: false });
  expect(server).toHaveBeenCalledWith(false, true, true);
  server.mockReturnValue({ ...base, state: 'pending' });
  hook.rerender(undefined);
  expect(hook.result.current).toMatchObject({ status: 'pending', ready: false });
});

it('allows running hosts and non-owner users only after health succeeds', () => {
  server.mockReturnValue({ ...base, state: 'running', apiReady: true });
  const hook = renderHook(() => useAnalysisAvailability(true, true));
  expect(hook.result.current).toMatchObject({ status: 'ready', ready: true });
  server.mockReturnValue({ ...base, state: 'running', apiReady: true, busy: true });
  hook.rerender(undefined);
  expect(hook.result.current.ready).toBe(true);
  server.mockReturnValue({ ...base, state: null, denied: true, managementErrorStatus: 403, apiReady: true });
  hook.rerender(undefined);
  expect(hook.result.current).toMatchObject({ status: 'ready', ready: true });
  server.mockReturnValue({ ...base, state: null, denied: true, managementErrorStatus: 403, apiReady: false });
  hook.rerender(undefined);
  expect(hook.result.current).toMatchObject({ status: 'unreachable', ready: false });
});

it('blocks requests on blur, background, and management errors', () => {
  server.mockReturnValue({ ...base, state: 'running', apiReady: true });
  const hook = renderHook(({ focused, active }: { focused: boolean; active: boolean }) =>
    useAnalysisAvailability(focused, active), { initialProps: { focused: false, active: true } });
  expect(hook.result.current.ready).toBe(false);
  hook.rerender({ focused: true, active: false });
  expect(hook.result.current.ready).toBe(false);
  server.mockReturnValue({ ...base, state: 'running', apiReady: true, error: 'timeout' });
  hook.rerender({ focused: true, active: true });
  expect(hook.result.current).toMatchObject({ status: 'error', ready: false });
});
