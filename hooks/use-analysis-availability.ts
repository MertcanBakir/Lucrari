import { useNetworkStatus } from '@/context/network-context';
import { useServerManagement } from '@/hooks/use-server-management';

export type AnalysisAvailabilityStatus =
  | 'checking' | 'ready' | 'stopped' | 'pending' | 'stopping' | 'unreachable' | 'error' | 'unauthorized';

export function useAnalysisAvailability(isFocused: boolean, isAppActive: boolean) {
  const { isOffline } = useNetworkStatus();
  const server = useServerManagement(false, !isOffline, !isOffline);
  if (isOffline) return { status: 'unreachable' as AnalysisAvailabilityStatus, ready: false, refresh: server.refresh };
  let status: AnalysisAvailabilityStatus = 'checking';
  if (!server.hasSession || server.managementErrorStatus === 401) status = 'unauthorized';
  else if (server.error) status = 'error';
  else if (server.denied) status = server.apiReady ? 'ready' : 'unreachable';
  else if (server.state === 'stopped' || server.state === 'pending' || server.state === 'stopping') {
    status = server.state;
  } else if (server.state === 'running') status = server.apiReady ? 'ready' : 'unreachable';

  return {
    status,
    ...(status === 'ready' && server.version ? { version: server.version } : {}),
    ready: status === 'ready' && isFocused && isAppActive,
    refresh: server.refresh,
  };
}
