import { act, renderHook } from '@testing-library/react-native';
import { Alert, Platform } from 'react-native';
import { useAccountReset } from '@/hooks/use-account-reset';

beforeEach(() => {
  jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  jest.replaceProperty(Platform, 'OS', 'web');
});
afterEach(() => jest.restoreAllMocks());

it('asks for confirmation and resets with a generated intent after confirmation', async () => {
  const resetAccount = jest.fn().mockResolvedValue(undefined);
  const { result } = renderHook(() => useAccountReset(resetAccount));

  await act(async () => result.current.requestReset());
  const actions = jest.mocked(Alert.alert).mock.calls[0][2]!;
  expect(actions[0]).toMatchObject({ text: 'Vazgeç', style: 'cancel' });
  await act(async () => actions[1].onPress?.());

  expect(resetAccount).toHaveBeenCalledWith(expect.any(String));
  expect(Alert.alert).toHaveBeenLastCalledWith('Yatırımlar Sıfırlandı', expect.any(String));
  expect(result.current.isResetting).toBe(false);
});

it('offers retry for transient errors while keeping the same reset intent', async () => {
  const resetAccount = jest.fn().mockRejectedValueOnce(Object.assign(new Error('offline'), { code: 'NETWORK_ERROR' })).mockResolvedValue(undefined);
  const { result } = renderHook(() => useAccountReset(resetAccount));
  await act(async () => result.current.requestReset());
  await act(async () => jest.mocked(Alert.alert).mock.calls[0][2]![1].onPress?.());

  const firstIntent = resetAccount.mock.calls[0][0];
  const retry = jest.mocked(Alert.alert).mock.calls.at(-1)![2]![1];
  await act(async () => retry.onPress?.());
  expect(resetAccount.mock.calls.map(([intent]) => intent)).toEqual([firstIntent, firstIntent]);
});

it('reports non-retryable errors without a retry action', async () => {
  const resetAccount = jest.fn().mockRejectedValue(new Error('denied'));
  const { result } = renderHook(() => useAccountReset(resetAccount));
  await act(async () => result.current.requestReset());
  await act(async () => jest.mocked(Alert.alert).mock.calls[0][2]![1].onPress?.());
  expect(Alert.alert).toHaveBeenLastCalledWith('İşlem Başarısız', 'denied', [{ text: 'Tamam' }]);
});
