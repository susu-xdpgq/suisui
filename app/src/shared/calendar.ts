import { Lunar, LunarMonth } from 'lunar-typescript';
import type { ImportantEvent, Occurrence } from './types';

/** Application support boundary, deliberately narrower than the library's algorithms. */
export const MIN_YEAR = 1900;
export const MAX_YEAR = 2100;
const DAY_MS = 86_400_000;
const pad = (value: number): string => String(value).padStart(2, '0');
const leapYear = (year: number): boolean => year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);

export function formatLocalDate(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function parseLocalDate(value: string): Date {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) throw new Error('日期格式无效');
  const result = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  if (formatLocalDate(result) !== value) throw new Error('日期不存在');
  return result;
}

function dayNumber(date: Date): number {
  return Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / DAY_MS;
}

function assertDate(date: Date): void {
  if (!(date instanceof Date) || !Number.isFinite(date.getTime())) throw new Error('日期无效');
}

function occurrenceForYear(event: ImportantEvent, year: number, from: Date): Occurrence | null {
  if (year < MIN_YEAR || year > MAX_YEAR || (event.year !== undefined && year < event.year)) return null;
  let date: string;
  const notes: string[] = [];
  if (event.calendar === 'lunar') {
    let month = LunarMonth.fromYm(year, event.isLeapMonth ? -event.month : event.month);
    if (!month && event.isLeapMonth) {
      if (event.leapMonthPolicy === 'skip') return null;
      month = LunarMonth.fromYm(year, event.month);
      notes.push(`本年没有闰${event.month}月，采用普通${event.month}月`);
    }
    if (!month) return null;
    const day = Math.min(event.day, month.getDayCount());
    if (day !== event.day) notes.push(`本月只有${day}天，采用本月最后一天`);
    date = Lunar.fromYmd(year, month.getMonth(), day).getSolar().toYmd();
  } else {
    let month = event.month;
    let day = event.day;
    if (month === 2 && day === 29 && !leapYear(year)) {
      month = event.leapDayPolicy === 'mar1' ? 3 : 2;
      day = event.leapDayPolicy === 'mar1' ? 1 : 28;
      notes.push(`本年不是闰年，采用${month}月${day}日`);
    }
    date = `${year}-${pad(month)}-${pad(day)}`;
  }
  if (date < `${MIN_YEAR}-01-01` || date > `${MAX_YEAR}-12-31`) return null;
  const result: Occurrence = {
    date,
    sourceYear: year,
    daysUntil: dayNumber(parseLocalDate(date)) - dayNumber(from),
    adjusted: notes.length > 0,
  };
  if (event.year !== undefined) result.age = year - event.year;
  if (notes.length) result.adjustmentNote = notes.join('；');
  return result;
}

/** Includes today regardless of the current clock time; counts civil days, not 24-hour periods. */
export function nextOccurrence(event: ImportantEvent, now = new Date()): Occurrence | null {
  assertDate(now);
  if (now.getFullYear() < MIN_YEAR || now.getFullYear() > MAX_YEAR) return null;
  const firstYear = event.calendar === 'lunar' ? now.getFullYear() - 1 : now.getFullYear();
  for (let year = Math.max(MIN_YEAR, firstYear, event.year ?? MIN_YEAR); year <= MAX_YEAR; year++) {
    const occurrence = occurrenceForYear(event, year, now);
    if (occurrence && occurrence.daysUntil >= 0) return occurrence;
  }
  return null;
}

/** [from's civil date, the same month/day `years` later), bounded to 1900–2100. */
export function getOccurrences(event: ImportantEvent, from: Date, years: number): Occurrence[] {
  assertDate(from);
  if (!Number.isInteger(years) || years < 1 || years > MAX_YEAR - MIN_YEAR + 1) {
    throw new Error('导出年数必须为 1–201 年');
  }
  if (from.getFullYear() < MIN_YEAR || from.getFullYear() > MAX_YEAR) {
    throw new Error('日期支持范围为 1900–2100 年');
  }
  // A leap-day range ends on February 28 in the target non-leap year.
  const endYear = from.getFullYear() + years;
  const endDay = from.getMonth() === 1 && from.getDate() === 29 && !leapYear(endYear) ? 28 : from.getDate();
  const end = new Date(endYear, from.getMonth(), endDay);
  const upperBound = Math.min(dayNumber(end), dayNumber(new Date(MAX_YEAR + 1, 0, 1)));
  const firstYear = event.calendar === 'lunar' ? from.getFullYear() - 1 : from.getFullYear();
  const results: Occurrence[] = [];
  for (let year = Math.max(MIN_YEAR, firstYear, event.year ?? MIN_YEAR); year <= Math.min(MAX_YEAR, endYear); year++) {
    const occurrence = occurrenceForYear(event, year, from);
    if (occurrence && occurrence.daysUntil >= 0 && dayNumber(parseLocalDate(occurrence.date)) < upperBound) {
      results.push(occurrence);
    }
  }
  return results.sort((a, b) => a.date.localeCompare(b.date));
}

/** Calendar subtraction preserves the requested wall-clock time across DST boundaries. */
export function getReminderDate(event: ImportantEvent, occurrence: Occurrence): Date {
  if (!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(event.reminder.time)) throw new Error('提醒时间无效');
  if (!Number.isInteger(event.reminder.daysBefore) || event.reminder.daysBefore < 0 || event.reminder.daysBefore > 365) {
    throw new Error('提前天数必须为 0–365 天');
  }
  const date = parseLocalDate(occurrence.date);
  const [hours, minutes] = event.reminder.time.split(':').map(Number);
  if (event.sameDayOverrideDate !== occurrence.date) date.setDate(date.getDate() - event.reminder.daysBefore);
  date.setHours(hours, minutes, 0, 0);
  return date;
}

/**
 * Minutes from the all-day event's start (local midnight) to its reminder; negative is before.
 * Real elapsed minutes, not days × 1440: a day can have 23 or 25 hours where clocks change.
 */
export function alarmMinutes(event: ImportantEvent, occurrence: Occurrence): number {
  return Math.round((getReminderDate(event, occurrence).getTime() - parseLocalDate(occurrence.date).getTime()) / 60_000);
}

/** Traditional names, index 0 = 正月 / 初一. */
export const LUNAR_MONTHS = ['正', '二', '三', '四', '五', '六', '七', '八', '九', '十', '冬', '腊'] as const;
export const LUNAR_DAYS = ['初一', '初二', '初三', '初四', '初五', '初六', '初七', '初八', '初九', '初十', '十一', '十二', '十三', '十四', '十五', '十六', '十七', '十八', '十九', '二十', '廿一', '廿二', '廿三', '廿四', '廿五', '廿六', '廿七', '廿八', '廿九', '三十'] as const;

/** Days a solar month can have when the year is unknown (February allows the 29th). */
export function solarMonthLength(month: number, year?: number): number {
  return new Date(year ?? 2000, month, 0).getDate();
}

export function describeDate(event: ImportantEvent): string {
  const year = event.year === undefined ? '' : `${event.year}年`;
  if (event.calendar === 'solar') return `公历 ${year}${event.month}月${event.day}日`;
  return `农历 ${year}${event.isLeapMonth ? '闰' : ''}${LUNAR_MONTHS[event.month - 1]}月${LUNAR_DAYS[event.day - 1]}`;
}
