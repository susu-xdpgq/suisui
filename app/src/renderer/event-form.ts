import { LUNAR_DAYS, LUNAR_MONTHS, solarMonthLength } from '../shared/calendar';
import type { ImportantEvent, Person } from '../shared/types';

/** Form-only placeholder for a month or day not picked yet. Saved data always holds 1–12 / 1–31. */
export const UNSET = 0;

export const hasDate = (event: Pick<ImportantEvent, 'month' | 'day'>) => event.month !== UNSET && event.day !== UNSET;

const DEFAULT_TITLES: Record<ImportantEvent['kind'], string> = { birthday: '生日', anniversary: '纪念日', custom: '' };

/** Changing the kind only replaces a title that is still an automatic default, never one the person typed. */
export function titleForKind(current: string, kind: ImportantEvent['kind']): string {
  return Object.values(DEFAULT_TITLES).includes(current.trim()) ? DEFAULT_TITLES[kind] : current;
}

export function monthOptions(calendar: ImportantEvent['calendar']) {
  return Array.from({ length: 12 }, (_, index) => ({ value: index + 1, label: calendar === 'lunar' ? `${LUNAR_MONTHS[index]}月` : `${index + 1} 月` }));
}

const maxDay = (calendar: ImportantEvent['calendar'], month: number) => calendar === 'lunar' ? 30 : month === UNSET ? 31 : solarMonthLength(month);

/** Lunar months list up to 三十; solar months list only days that month can have (February up to the 29th). */
export function dayOptions(calendar: ImportantEvent['calendar'], month: number) {
  return Array.from({ length: maxDay(calendar, month) }, (_, index) => ({ value: index + 1, label: calendar === 'lunar' ? LUNAR_DAYS[index] : `${index + 1} 日` }));
}

/** A day the new month or calendar cannot have goes back to unpicked instead of silently becoming another date. */
function keepDay(event: ImportantEvent, calendar: ImportantEvent['calendar'], month: number): number {
  return event.day > maxDay(calendar, month) ? UNSET : event.day;
}

export function withMonth(event: ImportantEvent, month: number): Partial<ImportantEvent> {
  return { month, day: keepDay(event, event.calendar, month) };
}

export function withCalendar(event: ImportantEvent, calendar: ImportantEvent['calendar']): Partial<ImportantEvent> {
  return calendar === 'solar' ? { calendar, isLeapMonth: false, day: keepDay(event, calendar, event.month) } : { calendar, day: keepDay(event, calendar, event.month) };
}

const validDays = (days: number) => Number.isInteger(days) && days >= 0 && days <= 365;

/** Problems the form can explain in plain words before the stricter storage validation runs. */
export function draftProblem(person: Person): { message: string; eventId?: string } | undefined {
  if (!person.name.trim()) return { message: '先写下这位亲友的名字吧。' };
  for (const event of person.events) {
    const title = event.title.trim();
    if (!title) return { message: '请为每一个日子填写名称。', eventId: event.id };
    if (!hasDate(event)) return { message: `请为「${title}」选好月和日。`, eventId: event.id };
    if (event.reminder.enabled && !validDays(event.reminder.daysBefore)) return { message: `「${title}」的提前天数请填 0–365 的整数。`, eventId: event.id };
  }
  return undefined;
}

/** A switched-off reminder keeps no half-typed day count, so storage validation never rejects a hidden field. */
export function normalizeReminder(event: ImportantEvent): ImportantEvent {
  return event.reminder.enabled || validDays(event.reminder.daysBefore) ? event : { ...event, reminder: { ...event.reminder, daysBefore: 7 } };
}
