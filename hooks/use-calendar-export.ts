import { useEffect, useMemo, useState } from 'react';
import { Alert, Platform } from 'react-native';
import { haptics as Haptics } from '@/services/feedback/haptics';
import { exportEventsToAppleCalendar, openAppleCalendar } from '@/services/calendar/apple-calendar-service';
import { reconcileExportSelection, type FilteredCalendarDataResult, type CalendarEventViewModel } from '@/utils/calendar-event-filter';

type CalendarExportData = Pick<FilteredCalendarDataResult, 'dayIndicators' | 'eventsByDate'>;

export function useCalendarExport(
  { dayIndicators, eventsByDate }: CalendarExportData,
  selectedDayDateKey: string,
  selectedDate: Date,
) {
  const [isExportMode, setIsExportMode] = useState(false);
  const [selectedExportDates, setSelectedExportDates] = useState<Set<string>>(new Set());
  const [isExporting, setIsExporting] = useState(false);

  useEffect(() => {
    setSelectedExportDates((prev) => {
      const next = reconcileExportSelection(prev, dayIndicators);
      if (next.size === prev.size && Array.from(next).every((key) => prev.has(key))) return prev;
      return next;
    });
  }, [dayIndicators]);

  const allEventDateKeysInMonth = useMemo(() => Object.keys(dayIndicators).filter(
    (key) => (dayIndicators[key]?.count ?? 0) > 0
  ), [dayIndicators]);

  const eventsToExport: CalendarEventViewModel[] = useMemo(() => {
    const list: CalendarEventViewModel[] = [];
    for (const dateKey of selectedExportDates) list.push(...(eventsByDate[dateKey] || []));
    return list;
  }, [selectedExportDates, eventsByDate]);

  const clearSelection = () => setSelectedExportDates(new Set());

  const toggleDayForExport = (dateKey: string) => {
    setSelectedExportDates((prev) => {
      const next = new Set(prev);
      if (next.has(dateKey)) next.delete(dateKey);
      else next.add(dateKey);
      return next;
    });
  };

  const selectAllMonth = async () => {
    if (Platform.OS !== 'web') {
      try { await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); } catch { /* Fallback */ }
    }
    setSelectedExportDates(new Set(allEventDateKeysInMonth));
  };

  const clearExportSelection = async () => {
    if (Platform.OS !== 'web') {
      try { await Haptics.selectionAsync(); } catch { /* Fallback */ }
    }
    clearSelection();
  };

  const toggleExportMode = async () => {
    if (Platform.OS !== 'web') {
      try { await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium); } catch { /* Fallback */ }
    }
    if (isExportMode) {
      setIsExportMode(false);
      clearSelection();
    } else {
      setIsExportMode(true);
      const indicator = dayIndicators[selectedDayDateKey];
      setSelectedExportDates(indicator && indicator.count > 0 ? new Set([selectedDayDateKey]) : new Set());
    }
  };

  const executeExport = async () => {
    if (eventsToExport.length === 0) {
      Alert.alert('Olay Seçilmedi', 'Lütfen takvime aktarmak istediğiniz günleri seçin.');
      return;
    }

    if (Platform.OS !== 'web') {
      try { await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium); } catch { /* Fallback */ }
    }

    setIsExporting(true);
    const result = await exportEventsToAppleCalendar(eventsToExport);
    setIsExporting(false);

    if (result.success) {
      if (Platform.OS !== 'web') {
        try { await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success); } catch { /* Fallback */ }
      }
      Alert.alert(
        'Apple Takvime Eklendi! ',
        `${result.addedCount} finansal olay mevcut Apple Takviminize aktarıldı.`,
        [
          { text: 'Apple Takvimi Aç', onPress: () => openAppleCalendar(selectedDate) },
          { text: 'Tamam', style: 'default', onPress: () => { setIsExportMode(false); clearSelection(); } },
        ]
      );
    } else {
      Alert.alert('Aktarım Tamamlanamadı', result.error || 'Takvim izinleri kontrol edilemedi.');
    }
  };

  return {
    isExportMode,
    selectedExportDates,
    isExporting,
    allEventDateKeysInMonth,
    eventsToExport,
    clearSelection,
    toggleDayForExport,
    selectAllMonth,
    clearExportSelection,
    toggleExportMode,
    executeExport,
  };
}
