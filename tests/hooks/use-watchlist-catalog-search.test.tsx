import { act, renderHook } from '@testing-library/react-native';
import { useWatchlistCatalogSearch } from '@/hooks/use-watchlist-catalog-search';
import { searchInstrumentsDetailed } from '@/services/portfolio/instrument-service';
import { deferred } from '../fixtures/helpers/deferred';
import { assetId, date, watched } from '../fixtures/ui/fixtures';

jest.mock('@/services/portfolio/instrument-service', () => ({ searchInstrumentsDetailed: jest.fn() }));

const search = jest.mocked(searchInstrumentsDetailed);
const emptyResult = { items: [], error: null, isStale: false, hasMore: false };
const item = {
  id: assetId, symbol: watched.symbol, companyName: watched.companyName, market: watched.market,
  assetType: watched.assetType, currency: watched.currency, price: watched.price, hasPrice: true,
  isStale: false, staleReason: null, changePercent: 5, changeAmount: 5, priceAt: date,
};

beforeEach(() => {
  jest.useFakeTimers();
  search.mockReset();
  search.mockResolvedValue(emptyResult);
});

afterEach(() => {
  jest.useRealTimers();
});

it('debounces query changes and uses the current category', async () => {
  const hook = renderHook(() => useWatchlistCatalogSearch(true));
  act(() => {
    hook.result.current.setSearchQuery('A');
    hook.result.current.setSearchQuery('AAPL');
    hook.result.current.setActiveCategory('NASDAQ100');
  });
  act(() => { jest.advanceTimersByTime(249); });
  expect(search).not.toHaveBeenCalled();
  await act(async () => { jest.advanceTimersByTime(1); });
  expect(search).toHaveBeenCalledTimes(1);
  expect(search).toHaveBeenCalledWith('AAPL', 'NASDAQ100', 20, 0);
});

it('ignores an older response after the modal closes', async () => {
  const pending = deferred<Awaited<ReturnType<typeof searchInstrumentsDetailed>>>();
  search.mockReturnValueOnce(pending.promise);
  const hook = renderHook(({ visible }: { visible: boolean }) => useWatchlistCatalogSearch(visible), {
    initialProps: { visible: true },
  });
  await act(async () => { jest.advanceTimersByTime(250); });
  expect(search).toHaveBeenCalledTimes(1);
  hook.rerender({ visible: false });
  await act(async () => { pending.resolve({ ...emptyResult, error: 'stale failure' }); });
  expect(hook.result.current.searchQuery).toBe('');
  expect(hook.result.current.searchState.error).toBeNull();
  expect(search).toHaveBeenCalledTimes(1);
});

it('does not dispatch duplicate load-more requests', async () => {
  const pending = deferred<Awaited<ReturnType<typeof searchInstrumentsDetailed>>>();
  search.mockResolvedValueOnce({ ...emptyResult, items: [item], hasMore: true });
  search.mockReturnValueOnce(pending.promise);
  const hook = renderHook(() => useWatchlistCatalogSearch(true));
  await act(async () => { jest.advanceTimersByTime(250); });
  act(() => {
    hook.result.current.loadMore();
    hook.result.current.loadMore();
  });
  expect(search).toHaveBeenCalledTimes(2);
  expect(search).toHaveBeenLastCalledWith('', 'ALL', 20, 1);
  await act(async () => { pending.resolve(emptyResult); });
});
