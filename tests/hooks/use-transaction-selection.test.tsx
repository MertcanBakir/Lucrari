import { act, renderHook } from '@testing-library/react-native';
import type { RefObject } from 'react';

import { useTransactionSelection } from '@/hooks/use-transaction-selection';
import { searchInstrumentsDetailed } from '@/services/portfolio/instrument-service';
import type { MutationIntent } from '@/utils/mutation-intent';
import { deferred } from '../fixtures/helpers/deferred';
import { assetId, date, position } from '../fixtures/ui/fixtures';

jest.mock('@/services/portfolio/instrument-service', () => ({ searchInstrumentsDetailed: jest.fn() }));

const search = jest.mocked(searchInstrumentsDetailed);
const emptyResult = { items: [], error: null, isStale: false, hasMore: false };
const item = {
  id: assetId, symbol: 'THYAO', companyName: 'Türk Hava Yolları', market: 'BIST100' as const,
  assetType: 'stock' as const, currency: 'TRY' as const, price: 100, hasPrice: true,
  isStale: false, staleReason: null, changePercent: 5, changeAmount: 5, priceAt: date,
};
const intentRef = { current: null } as RefObject<MutationIntent | null>;
const positions = [position];

beforeEach(() => {
  jest.useFakeTimers();
  search.mockReset().mockResolvedValue(emptyResult);
  intentRef.current = null;
});

afterEach(() => jest.useRealTimers());

it('discards an older catalog response when the category changes before the next search', async () => {
  const oldRequest = deferred<Awaited<ReturnType<typeof searchInstrumentsDetailed>>>();
  search.mockReturnValueOnce(oldRequest.promise)
    .mockResolvedValueOnce({ ...emptyResult, items: [item] });
  const hook = renderHook(() => useTransactionSelection({ visible: true, initialType: 'BUY', positions, intentRef }));

  await act(async () => { jest.advanceTimersByTime(250); });
  act(() => { hook.result.current.handleSelectCategory('ALL'); });
  await act(async () => { oldRequest.resolve({ ...emptyResult, error: 'old error' }); });
  expect(hook.result.current.catalogError).toBeNull();
  expect(hook.result.current.catalogInstruments).toEqual([]);

  await act(async () => { jest.advanceTimersByTime(250); });
  expect(search).toHaveBeenLastCalledWith('', undefined, 20, 0);
  expect(hook.result.current.catalogInstruments).toEqual([item]);
});

it('issues one pagination request and ignores its result after a new search starts', async () => {
  const nextPage = deferred<Awaited<ReturnType<typeof searchInstrumentsDetailed>>>();
  search.mockResolvedValueOnce({ ...emptyResult, items: [item], hasMore: true })
    .mockReturnValueOnce(nextPage.promise)
    .mockResolvedValueOnce(emptyResult);
  const hook = renderHook(() => useTransactionSelection({ visible: true, initialType: 'BUY', positions, intentRef }));
  await act(async () => { jest.advanceTimersByTime(250); });

  act(() => {
    void hook.result.current.handleLoadMoreCatalog();
    void hook.result.current.handleLoadMoreCatalog();
  });
  expect(search).toHaveBeenCalledTimes(2);
  expect(search).toHaveBeenLastCalledWith('', 'BIST100', 20, 1);

  act(() => { hook.result.current.setTxSearchQuery('missing'); });
  await act(async () => { nextPage.resolve({ ...emptyResult, items: [{ ...item, id: 'another-id' }] }); });
  expect(hook.result.current.catalogInstruments).toEqual([item]);

  await act(async () => { jest.advanceTimersByTime(250); });
  expect(search).toHaveBeenLastCalledWith('missing', 'BIST100', 20, 0);
  expect(hook.result.current.catalogInstruments).toEqual([]);
});

it('selects the first owned position for a sale and resets the pending intent', () => {
  intentRef.current = { payloadKey: 'prior', clientRequestId: assetId, timestamp: date };
  const hook = renderHook(() => useTransactionSelection({ visible: true, initialType: 'BUY', positions, intentRef }));
  act(() => { hook.result.current.handleSelectTxType('SELL'); });
  expect(hook.result.current.selectedInstrument?.id).toBe(position.instrument_id);
  expect(hook.result.current.quantityInput).toBe(String(position.quantity));
  expect(hook.result.current.maxOwnedQuantity).toBe(Number(position.quantity));
  expect(intentRef.current).toBeNull();
});
