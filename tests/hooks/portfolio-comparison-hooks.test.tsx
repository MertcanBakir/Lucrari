import { act, renderHook, waitFor } from '@testing-library/react-native';
import { usePortfolioComparison } from '@/hooks/use-portfolio-comparison';
import { usePortfolioChartReturn } from '@/hooks/use-portfolio-chart-return';
import { ensureDefaultPortfolio } from '@/services/portfolio/portfolio-service';
import { fetchComparison } from '@/services/portfolio/portfolio-comparison-service';
import { fetchPortfolioChartReturn } from '@/services/portfolio/portfolio-chart-service';
import { deferred } from '../fixtures/helpers/deferred';

jest.mock('@/services/portfolio/portfolio-service', () => ({ ensureDefaultPortfolio: jest.fn() }));
jest.mock('@/services/portfolio/portfolio-comparison-service', () => ({ fetchComparison: jest.fn() }));
jest.mock('@/services/portfolio/portfolio-chart-service', () => ({ fetchPortfolioChartReturn: jest.fn() }));
const summary = { date: '2026-01-01', capturedAt: '2026-01-01T12:00:00Z', pnl: 20, invested: 100, isPartial: false };
beforeEach(() => { jest.resetAllMocks(); jest.mocked(ensureDefaultPortfolio).mockResolvedValue({ id: 'p' } as Awaited<ReturnType<typeof ensureDefaultPortfolio>>); });

it('loads a summary, clears it for a signed-out user, and reports errors', async () => {
  jest.mocked(fetchPortfolioChartReturn).mockResolvedValueOnce(summary).mockRejectedValueOnce(new Error('offline'));
  const hook = renderHook(({ user, revision }: { user: string | null; revision: boolean }) => usePortfolioChartReturn(user, 'ALL', 'TRY', revision), { initialProps: { user: 'a', revision: false } });
  await waitFor(() => expect(hook.result.current.data).toEqual(summary));
  hook.rerender({ user: null, revision: false });
  expect(hook.result.current).toEqual({ data: null, loading: false, error: false });
  hook.rerender({ user: 'b', revision: false });
  await waitFor(() => expect(hook.result.current.error).toBe(true));
});

it('does not expose a late comparison for a different account or filter', async () => {
  const pending = deferred<Awaited<ReturnType<typeof fetchComparison>>>();
  jest.mocked(fetchComparison).mockReturnValueOnce(pending.promise).mockResolvedValueOnce([]);
  const hook = renderHook(({ user, enabled, revision }: { user: string | null; enabled: boolean; revision: boolean }) => usePortfolioComparison(user, 'ALL', '1M', 'TRY', enabled, revision), { initialProps: { user: 'a', enabled: true, revision: false } });
  await waitFor(() => expect(fetchComparison).toHaveBeenCalledTimes(1));
  hook.rerender({ user: 'b', enabled: true, revision: false });
  await waitFor(() => expect(hook.result.current.loading).toBe(false));
  await act(async () => pending.resolve([{ date: '2026-01-01', at: '', portfolio: 99, BIST100: null, NASDAQ100: null, USDTRY: null, TR_CPI: null, US_CPI: null }]));
  expect(hook.result.current.points).toEqual([]);
  hook.rerender({ user: null, enabled: false, revision: true });
  expect(hook.result.current.loading).toBe(false);
});

it('reports comparison loading failures after a retry', async () => {
  jest.mocked(fetchComparison).mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce([]);
  const hook = renderHook(({ revision }: { revision: boolean }) => usePortfolioComparison('a', 'ALL', '1M', 'USD', true, revision), { initialProps: { revision: false } });
  await waitFor(() => expect(hook.result.current.error).toBe(true));
  hook.rerender({ revision: true });
  expect(hook.result.current.loading).toBe(true);
  hook.rerender({ revision: false });
  await waitFor(() => expect(hook.result.current.error).toBe(false));
});

 it('waits for the chart snapshot before requesting a summary and fetches once', async () => {
  jest.mocked(fetchPortfolioChartReturn).mockResolvedValue(summary);
  const hook = renderHook(({ loading }: { loading: boolean }) => usePortfolioChartReturn('a', 'ALL', 'TRY', loading), { initialProps: { loading: true } });
  expect(fetchPortfolioChartReturn).not.toHaveBeenCalled();
  hook.rerender({ loading: false });
  await waitFor(() => expect(hook.result.current.data).toEqual(summary));
  expect(fetchPortfolioChartReturn).toHaveBeenCalledTimes(1);
  hook.rerender({ loading: true });
  hook.rerender({ loading: false });
  await waitFor(() => expect(fetchPortfolioChartReturn).toHaveBeenCalledTimes(2));
});
