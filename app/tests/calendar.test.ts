import { afterEach, describe, expect, it } from 'vitest';
import { describeDate, getOccurrences, getReminderDate, nextOccurrence } from '../src/shared/calendar';
import type { ImportantEvent } from '../src/shared/types';

const base: ImportantEvent = {
  id: 'birthday', title: '生日', kind: 'birthday', calendar: 'solar', month: 10, day: 22,
  isLeapMonth: false, leapMonthPolicy: 'regular', leapDayPolicy: 'feb28',
  reminder: { enabled: true, channel: 'system', daysBefore: 7, time: '09:00' },
};
const lunar = (patch: Partial<ImportantEvent> = {}): ImportantEvent => ({ ...base, calendar: 'lunar', month: 1, day: 1, ...patch });
const originalTZ = process.env.TZ;
afterEach(() => { if (originalTZ === undefined) delete process.env.TZ; else process.env.TZ = originalTZ; });

describe('civil date recurrence', () => {
  it('keeps today visible after the reminder time and omits age for an unknown birth year', () => {
    expect(nextOccurrence(base, new Date(2026, 9, 22, 23, 59))).toEqual({ date: '2026-10-22', sourceYear: 2026, daysUntil: 0, adjusted: false });
    expect(nextOccurrence({ ...base, year: 2000 }, new Date(2026, 9, 23))).toMatchObject({ date: '2027-10-22', age: 27 });
  });

  it('never creates anniversaries before a supplied origin year', () => {
    expect(nextOccurrence({ ...base, year: 2028 }, new Date(2026, 9, 1))).toMatchObject({ date: '2028-10-22', age: 0 });
  });

  it('offers both common-year policies for February 29 and returns to February 29 in a leap year', () => {
    const event = { ...base, month: 2, day: 29, year: 2000 };
    expect(nextOccurrence(event, new Date(2027, 0, 1))).toMatchObject({ date: '2027-02-28', adjusted: true, age: 27 });
    expect(nextOccurrence({ ...event, leapDayPolicy: 'mar1' }, new Date(2027, 0, 1))).toMatchObject({ date: '2027-03-01', adjusted: true });
    expect(nextOccurrence(event, new Date(2028, 0, 1))).toMatchObject({ date: '2028-02-29', adjusted: false });
  });

  it('does not count a DST transition as a fractional civil day', () => {
    process.env.TZ = 'America/New_York';
    expect(nextOccurrence({ ...base, month: 3, day: 9 }, new Date(2026, 2, 7, 23))).toMatchObject({ daysUntil: 2 });
    const event = { ...base, month: 3, day: 9, reminder: { ...base.reminder, daysBefore: 2 } };
    const occurrence = nextOccurrence(event, new Date(2026, 2, 1))!;
    const reminder = getReminderDate(event, occurrence);
    expect(reminder.toISOString()).toBe('2026-03-07T14:00:00.000Z');
    expect(reminder.getHours()).toBe(9);
  });

  it('exports an exact date range, including its first date and excluding its end', () => {
    const occurrences = getOccurrences(base, new Date(2026, 9, 22, 23), 10);
    expect(occurrences).toHaveLength(10);
    expect(occurrences[0].date).toBe('2026-10-22');
    expect(occurrences.at(-1)?.date).toBe('2035-10-22');
  });

  it('bounds both source years and generated Gregorian dates to 1900–2100', () => {
    expect(getOccurrences({ ...base, month: 12, day: 31 }, new Date(2099, 0, 1), 10).map((o) => o.date)).toEqual(['2099-12-31', '2100-12-31']);
    expect(getOccurrences(lunar({ month: 12, day: 30 }), new Date(2100, 0, 1), 10).every((o) => o.date <= '2100-12-31')).toBe(true);
    expect(nextOccurrence(base, new Date(2101, 0, 1))).toBeNull();
    expect(() => getOccurrences(base, new Date(1899, 0, 1), 10)).toThrow('1900–2100');
  });
});

describe('lunar dates checked against Hong Kong Observatory tables', () => {
  // https://www.hko.gov.hk/tc/gts/time/calendar/text/files/T2026c.txt
  it('matches the 2026 Chinese New Year and keeps it date-based in a western time zone', () => {
    process.env.TZ = 'America/Los_Angeles';
    expect(nextOccurrence(lunar(), new Date(2026, 0, 1))).toMatchObject({ date: '2026-02-17', daysUntil: 47, sourceYear: 2026 });
    expect(nextOccurrence(lunar(), new Date(2026, 1, 17, 23, 30))).toMatchObject({ date: '2026-02-17', daysUntil: 0 });
  });

  // https://www.hko.gov.hk/tc/gts/time/calendar/text/files/T2025c.txt
  it('distinguishes ordinary and leap sixth months in 2025', () => {
    expect(nextOccurrence(lunar({ month: 6 }), new Date(2025, 0, 1))).toMatchObject({ date: '2025-06-25', adjusted: false });
    expect(nextOccurrence(lunar({ month: 6, isLeapMonth: true }), new Date(2025, 0, 1))).toMatchObject({ date: '2025-07-25', adjusted: false });
  });

  it('uses the ordinary month or skips the year when the desired leap month is absent', () => {
    const event = lunar({ month: 6, isLeapMonth: true });
    expect(nextOccurrence(event, new Date(2026, 0, 1))).toMatchObject({ date: '2026-07-14', adjusted: true });
    expect(getOccurrences({ ...event, leapMonthPolicy: 'skip' }, new Date(2026, 0, 1), 1)).toEqual([]);
    expect(nextOccurrence({ ...event, leapMonthPolicy: 'skip' }, new Date(2026, 0, 1))?.sourceYear).toBeGreaterThan(2026);
  });

  it('uses the last day of a 29-day month and explains the adjustment', () => {
    expect(nextOccurrence(lunar({ month: 2, day: 30 }), new Date(2026, 0, 1))).toMatchObject({ date: '2026-04-16', adjusted: true, adjustmentNote: '本月只有29天，采用本月最后一天' });
  });

  it('includes late lunar-year events falling in the following Gregorian January', () => {
    expect(nextOccurrence(lunar({ month: 12, day: 1, year: 2000 }), new Date(2026, 0, 1))).toMatchObject({ date: '2026-01-19', sourceYear: 2025, age: 25 });
  });

  it('describes the source lunar date without inventing a birth year', () => {
    expect(describeDate(lunar({ month: 6, day: 20, isLeapMonth: true }))).toBe('农历 闰六月二十');
  });
});
