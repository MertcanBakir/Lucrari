import { act, renderHook } from '@testing-library/react-native';
import { Alert, Platform } from 'react-native';
import { exportEventsToAppleCalendar } from '@/services/calendar/apple-calendar-service';
import { useCalendarExport } from '@/hooks/use-calendar-export';
type ExportData = Parameters<typeof useCalendarExport>[0];

jest.mock('@/services/calendar/apple-calendar-service', () => ({
  exportEventsToAppleCalendar: jest.fn(),
  openAppleCalendar: jest.fn(),
}));

const dateKey = '2026-12-03';
const event = { id: 'event-1', title: 'Rates', date: new Date(dateKey) } as never;
const initialData: ExportData = {
  dayIndicators: { [dateKey]: { count: 1, hasEarnings: true, hasEconomic: false } },
  eventsByDate: { [dateKey]: [event] },
};

beforeEach(() => {
  jest.replaceProperty(Platform, 'OS', 'web');
  jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  jest.mocked(exportEventsToAppleCalendar).mockResolvedValue({ success: true, addedCount: 1 });
});
afterEach(() => jest.restoreAllMocks());

it('starts export mode with the selected day and exports its events', async () => {
  const { result } = renderHook(() => useCalendarExport(initialData, dateKey, new Date(dateKey)));
  await act(async () => result.current.toggleExportMode());
  expect(result.current.selectedExportDates).toEqual(new Set([dateKey]));
  expect(result.current.eventsToExport).toEqual([event]);

  await act(async () => result.current.executeExport());
  expect(exportEventsToAppleCalendar).toHaveBeenCalledWith([event]);
  expect(Alert.alert).toHaveBeenCalledWith('Apple Takvime Eklendi! ', expect.stringContaining('1'), expect.any(Array));
  expect(result.current.isExporting).toBe(false);
});

it('selects all dates with events and reconciles dates removed from the month', async () => {
  const twoDays: ExportData = {
    dayIndicators: { [dateKey]: { count: 1, hasEarnings: true, hasEconomic: false }, '2026-12-04': { count: 2, hasEarnings: false, hasEconomic: true }, '2026-12-05': { count: 0, hasEarnings: false, hasEconomic: false } },
    eventsByDate: { [dateKey]: [event], '2026-12-04': [event, event] },
  };
  const { result, rerender } = renderHook((props: { data: typeof twoDays }) => useCalendarExport(props.data, dateKey, new Date(dateKey)), { initialProps: { data: twoDays } });
  await act(async () => result.current.selectAllMonth());
  expect(result.current.selectedExportDates).toEqual(new Set([dateKey, '2026-12-04']));
  expect(result.current.allEventDateKeysInMonth).toHaveLength(2);

  rerender({ data: { dayIndicators: { [dateKey]: { count: 1, hasEarnings: true, hasEconomic: false } }, eventsByDate: { [dateKey]: [event] } } });
  expect(result.current.selectedExportDates).toEqual(new Set([dateKey]));
  await act(async () => result.current.clearExportSelection());
  expect(result.current.selectedExportDates.size).toBe(0);
});

it('alerts when no events are selected and clears selection when leaving export mode', async () => {
  const { result } = renderHook(() => useCalendarExport({ dayIndicators: {}, eventsByDate: {} }, dateKey, new Date(dateKey)));
  await act(async () => result.current.executeExport());
  expect(Alert.alert).toHaveBeenCalledWith('Olay Seçilmedi', expect.any(String));
  await act(async () => result.current.toggleExportMode());
  await act(async () => result.current.toggleDayForExport(dateKey));
  await act(async () => result.current.toggleExportMode());
  expect(result.current.isExportMode).toBe(false);
  expect(result.current.selectedExportDates.size).toBe(0);
});
it('displays export failures', async () => {
  jest.mocked(exportEventsToAppleCalendar).mockResolvedValue({ success: false, addedCount: 0, error: 'permission denied' });
  const { result } = renderHook(() => useCalendarExport(initialData, dateKey, new Date(dateKey)));
  await act(async () => result.current.toggleDayForExport(dateKey));
  await act(async () => result.current.executeExport());
  expect(Alert.alert).toHaveBeenLastCalledWith('Aktarım Tamamlanamadı', 'permission denied');
});
