import { useEffect, useMemo, useState } from 'react';
import { isValidUUID } from '@/utils/validation';
import { isNotificationDate } from '@/utils/notification-routing';
import type { CalendarFilter } from '@/utils/calendar-event-filter';

export function useHomeCalendarNavigation(params: { date?: string; filter?: string; instrument?: string; event?: string; economicEvent?: string; notification?: string }) {
  const today = useMemo(() => new Date(), []);
  const [viewYear, setViewYear] = useState<number>(() => today.getFullYear());
  const [viewMonth, setViewMonth] = useState<number>(() => today.getMonth());
  const [selectedDate, setSelectedDate] = useState<Date>(() => today);
  const [activeFilter, setActiveFilter] = useState<CalendarFilter>('all');

  const [focusedEvent, setFocusedEvent] = useState<{ type: 'earnings'; id: string; instrument: string } | { type: 'economic'; id: string } | null>(null);
  useEffect(() => {
    if (!isNotificationDate(params.date)) return;
    setFocusedEvent(isValidUUID(params.economicEvent) ? { type: 'economic', id: params.economicEvent }
      : isValidUUID(params.event) && isValidUUID(params.instrument) ? { type: 'earnings', id: params.event, instrument: params.instrument } : null);
    const date = new Date(`${params.date}T12:00:00`);
    setSelectedDate(date);
    setViewYear(date.getFullYear());
    setViewMonth(date.getMonth());
    setActiveFilter(params.filter === 'portfolio' ? 'portfolio' : params.filter === 'watchlist' ? 'watchlist' : params.filter === 'economic' ? 'economic' : 'earnings');
  }, [params.date, params.filter, params.notification, params.event, params.instrument, params.economicEvent]);

  const isEconomicNotification = Boolean(params.notification && params.filter === 'economic' && isNotificationDate(params.date));
  return { viewYear, setViewYear, viewMonth, setViewMonth, selectedDate, setSelectedDate,
    activeFilter, setActiveFilter, focusedEvent, setFocusedEvent, isEconomicNotification };
}
