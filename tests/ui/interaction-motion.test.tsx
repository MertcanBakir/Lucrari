import { act, fireEvent, render, renderHook, screen } from '@testing-library/react-native';
import { Alert, PanResponder } from 'react-native';
import { DragSheet, shouldDismissSheet } from '@/components/ui/drag-sheet';
import { AnimatedTotal } from '@/components/feedback/value-motion';
import { usePullRefresh } from '@/components/feedback/pull-refresh';
import { LoadingSkeleton } from '@/components/feedback/loading-skeleton';
import { formatPortfolioValue } from '@/utils/financial-math';
import { haptics } from '@/services/feedback/haptics';

jest.mock('@/hooks/use-reduced-motion', () => ({ useReducedMotion: () => false }));

afterEach(() => { jest.useRealTimers(); jest.restoreAllMocks(); });

it('keeps short drags open and confirms before discarding a form', () => {
  expect(shouldDismissSheet(95, 0.1)).toBe(false);
  expect(shouldDismissSheet(20, 2)).toBe(false);
  expect(shouldDismissSheet(40, 1)).toBe(true);
  const create = jest.spyOn(PanResponder, 'create');
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  const dismiss = jest.fn();
  render(<DragSheet confirm onDismiss={dismiss} />);
  const config = create.mock.calls[0][0];
  const release = config.onPanResponderRelease!;
  act(() => release({} as never, { dy: 100, vy: 0 } as never));
  expect(dismiss).not.toHaveBeenCalled();
  alert.mock.calls[0][2]?.[1].onPress?.();
  expect(dismiss).toHaveBeenCalledTimes(1);
});

it('waits 200 ms before mounting placeholders and cleans up on unmount', () => {
  jest.useFakeTimers();
  const view = render(<LoadingSkeleton label="Bekleniyor" />);
  act(() => jest.advanceTimersByTime(199));
  expect(screen.queryByTestId('skeleton-cards', { includeHiddenElements: true })).toBeNull();
  act(() => jest.advanceTimersByTime(1));
  fireEvent(screen.getByTestId('skeleton-cards', { includeHiddenElements: true }), 'layout', { nativeEvent: { layout: { width: 320 } } });
  view.unmount();
});

it('announces final amounts immediately and never counts across currencies or missing prices', () => {
  jest.useFakeTimers();
  const view = render(<AnimatedTotal value={100} rate={25} mode="TRY" />);
  view.rerender(<AnimatedTotal value={200} rate={25} mode="TRY" />);
  expect(screen.getByLabelText(formatPortfolioValue(200, 'TRY', 25))).toBeOnTheScreen();
  act(() => jest.advanceTimersByTime(100));
  view.rerender(<AnimatedTotal value={200} rate={25} mode="USD" />);
  expect(screen.getByText(formatPortfolioValue(200, 'USD', 25))).toBeOnTheScreen();
  view.rerender(<AnimatedTotal value={null} rate={25} mode="USD" />);
  act(() => jest.advanceTimersByTime(500));
  expect(screen.getByText('—')).toBeOnTheScreen();
});

it('only signals a manual refresh once while an automatic refresh stays silent', () => {
  const play = jest.spyOn(haptics, 'play');
  const refresh = jest.fn();
  const hook = renderHook((busy: boolean) => usePullRefresh(busy, refresh, false, '#725766'), { initialProps: true });
  hook.rerender(false);
  expect(play).not.toHaveBeenCalled();
  act(() => { hook.result.current.pull(); hook.result.current.pull(); });
  hook.rerender(true);
  hook.rerender(false);
  expect(refresh).toHaveBeenCalledTimes(1);
  expect(play).toHaveBeenCalledTimes(1);
});
