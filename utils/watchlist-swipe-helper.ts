export type SwipeRowEvent =
  | { type: 'open'; instrumentId: string }
  | { type: 'close'; instrumentId: string }
  | { type: 'dismiss' };

export const DEFAULT_ACTION_WIDTH = 76;
// Distances are in points, velocities in points per second.
export function shouldOpenAfterSwipe(open: boolean, dx: number, velocity: number): boolean {
  'worklet';
  if (dx <= -10 && velocity <= -400) return true;
  if (dx >= 10 && velocity >= 400) return false;
  return open ? dx < 24 : dx <= -24;
}

export function computeSwipeOffset(start: number, dx: number): number {
  'worklet';
  return Math.max(-DEFAULT_ACTION_WIDTH, Math.min(0, start + dx));
}

/**
 * Pure state reducer for coordinating single active open row across the watchlist.
 * 
 * Rules:
 * - 'open': unconditionally sets the specified instrumentId as active.
 * - 'close': clears active state ONLY if the closing row is the current active row.
 * - 'dismiss': unconditionally clears active state (e.g. tapping another row, scrolling, opening modal).
 */
export function swipeRowReducer(
  currentActiveId: string | null,
  event: SwipeRowEvent
): string | null {
  switch (event.type) {
    case 'open':
      return event.instrumentId;
    case 'close':
      return currentActiveId === event.instrumentId ? null : currentActiveId;
    case 'dismiss':
      return null;
  }
}
