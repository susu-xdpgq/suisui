import { formatLocalDate } from './calendar';
import type { ImportantEvent, Occurrence, ReminderReceipts } from './types';

/** Written with the clock and offset of where it was sent, so changing the computer's time zone later cannot move it to another day. */
export function receiptTime(at: Date): string {
  const offset = -at.getTimezoneOffset();
  const pad = (value: number) => String(value).padStart(2, '0');
  const clock = new Date(at.getTime() + offset * 60_000).toISOString().slice(0, -1);
  return `${clock}${offset < 0 ? '-' : '+'}${pad(Math.floor(Math.abs(offset) / 60))}:${pad(Math.abs(offset) % 60)}`;
}

/** Versions up to 0.1.5 wrote UTC (ending in Z); those can only be read with the current time zone. */
const sentDate = (sentAt: string) => sentAt.endsWith('Z') ? formatLocalDate(new Date(sentAt)) : sentAt.slice(0, 10);

/**
 * One reminder per year, whatever is edited afterwards. Choosing 「仅这次改为当天提醒」 asks for one more on the day itself,
 * so then only a reminder sent on that day counts.
 */
export function isReminded(event: ImportantEvent, occurrence: Occurrence, receipts?: ReminderReceipts): boolean {
  const sentAt = receipts?.[occurrence.sourceYear];
  if (!sentAt) return false;
  return event.sameDayOverrideDate !== occurrence.date || sentDate(sentAt) >= occurrence.date;
}
