import { useCallback, useMemo, useRef, useState, type MutableRefObject } from 'react';
import { fetchAnalysisProviders, isAnalysisApiError } from '@/services/analysis/analysis-service';
import type { AnalysisProvidersResult } from '@/types/analysis';
import { getAnalysisModelCatalogError, resolveDefaultModels } from '@/utils/analysis';

function safeMessage(error: unknown): string {
  if (error instanceof Error && error.message.trim()) return error.message;
  return 'Analiz işlemi tamamlanamadı. Lütfen tekrar deneyin.';
}

export function useAnalysisProviders({ userId, activeUserRef, isApiReady, startRead, finishRead }: {
  userId: string | null; activeUserRef: MutableRefObject<string | null>; isApiReady: boolean;
  startRead: () => AbortController; finishRead: (controller: AbortController) => void;
}) {
  const [providers, setProviders] = useState<AnalysisProvidersResult | null>(null);
  const [providersUserId, setProvidersUserId] = useState<string | null>(null);
  const [isProvidersLoading, setIsProvidersLoading] = useState(false);
  const [providersError, setProvidersError] = useState<string | null>(null);
  const [isAccessDenied, setIsAccessDenied] = useState(false);

  const providersRequestTokenRef = useRef(0);
  const scopedProviders = providersUserId === userId ? providers : null;
  const modelSelection = useMemo(
    () => (scopedProviders ? resolveDefaultModels(scopedProviders) : null),
    [scopedProviders]
  );

  const loadProviders = useCallback(async (forceRefresh = false) => {
    const requestUserId = activeUserRef.current;
    if (!requestUserId || !isApiReady) return;
    const requestToken = ++providersRequestTokenRef.current;
    const controller = startRead();
    setIsProvidersLoading(true);
    setProvidersError(null);
    try {
      const result = await fetchAnalysisProviders({
        userId: requestUserId,
        forceRefresh,
        signal: controller.signal,
      });
      if (activeUserRef.current !== requestUserId || requestToken !== providersRequestTokenRef.current) return;
      setProviders(result);
      setIsAccessDenied(false);
      setProvidersUserId(requestUserId);
      setProvidersError(getAnalysisModelCatalogError(result));
    } catch (error) {
      if (activeUserRef.current !== requestUserId || requestToken !== providersRequestTokenRef.current) return;
      setProviders(null);
      setProvidersUserId(null);
      setProvidersError(safeMessage(error));
      setIsAccessDenied(isAnalysisApiError(error) && error.status === 403);
    } finally {
      finishRead(controller);
      if (activeUserRef.current === requestUserId && requestToken === providersRequestTokenRef.current) setIsProvidersLoading(false);
    }
  }, [activeUserRef, finishRead, isApiReady, startRead]);

  const refreshProviders = useCallback(
    async () => loadProviders(true),
    [loadProviders]
  );

  return { providersUserId, setProviders, setProvidersUserId, isProvidersLoading, setIsProvidersLoading,
    providersError, setProvidersError, isAccessDenied, setIsAccessDenied, providersRequestTokenRef,
    scopedProviders, modelSelection, loadProviders, refreshProviders };
}
