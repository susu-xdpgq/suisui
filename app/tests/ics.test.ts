import { afterEach, describe, expect, it } from 'vitest';
import { buildCalendar } from '../src/shared/ics';
import type { ImportantEvent, Person } from '../src/shared/types';

const event: ImportantEvent = {
  id: 'event-one', title: '生日', kind: 'birthday', calendar: 'lunar', month: 1, day: 1,
  isLeapMonth: false, leapMonthPolicy: 'regular', leapDayPolicy: 'feb28',
  reminder: { enabled: true, channel: 'calendar', daysBefore: 7, time: '09:00' },
};
const person: Person = { id: 'person-one', name: '林小满', relationship: '朋友', notes: 'PRIVATE-FAVORITE-SECRET', tone: 'sage', events: [event] };
const unfold = (value: string): string => value.replace(/\r\n[ \t]/g, '');
const originalTZ = process.env.TZ;
afterEach(() => { if (originalTZ === undefined) delete process.env.TZ; else process.env.TZ = originalTZ; });

describe('one-time iCalendar export', () => {
  it('uses explicit all-day dates and a single absolute UTC alarm at the requested local time', () => {
    process.env.TZ = 'Asia/Shanghai';
    const exported = buildCalendar(person, event, new Date(2026, 0, 1), 1);
    expect(exported.eventCount).toBe(1);
    expect(exported.throughYear).toBe(2026);
    const content = unfold(exported.content);
    expect(content).toContain('DTSTART;VALUE=DATE:20260217\r\nDTEND;VALUE=DATE:20260218');
    expect(content).toContain('TRIGGER;VALUE=DATE-TIME:20260210T010000Z');
    expect(content.match(/BEGIN:VALARM/g)).toHaveLength(1);
    expect(content).not.toMatch(/RRULE|REPEAT|PRIVATE-FAVORITE-SECRET/);
  });

  it('retains a 15-day lead time and a non-default minute', () => {
    process.env.TZ = 'Asia/Shanghai';
    const adjusted = { ...event, reminder: { ...event.reminder, daysBefore: 15, time: '18:35' } };
    expect(unfold(buildCalendar(person, adjusted, new Date(2026, 0, 1), 1).content)).toContain('TRIGGER;VALUE=DATE-TIME:20260202T103500Z');
  });

  it('recalculates lunar dates for every year rather than repeating a Gregorian date', () => {
    const result = buildCalendar(person, event, new Date(2025, 0, 1), 2);
    expect(result.eventCount).toBe(2);
    expect(result.content).toContain('DTSTART;VALUE=DATE:20250129');
    expect(result.content).toContain('DTSTART;VALUE=DATE:20260217');
  });

  it('does not include an alarm when reminders are disabled', () => {
    expect(buildCalendar(person, { ...event, reminder: { ...event.reminder, enabled: false } }, new Date(2026, 0, 1), 1).content).not.toContain('VALARM');
  });

  it('escapes untrusted text, folds UTF-8 to 75 octets, and uses CRLF', () => {
    const name = '名字含中文😀'.repeat(12) + ',;\\\nBEGIN:VEVENT';
    const content = buildCalendar({ ...person, name }, event, new Date(2026, 0, 1), 1).content;
    for (const line of content.split('\r\n')) expect(Buffer.byteLength(line, 'utf8')).toBeLessThanOrEqual(75);
    expect(content.replace(/\r\n/g, '')).not.toMatch(/[\r\n]/);
    expect(unfold(content).split('\r\n').filter((line) => line === 'BEGIN:VEVENT')).toHaveLength(1);
    expect(unfold(content)).toContain('\\,\\;\\\\\\nBEGIN:VEVENT');
    expect(unfold(content)).toContain('名字含中文😀'.repeat(12));
  });

  it('keeps occurrence UIDs stable across exports, without treating that as client deduplication', () => {
    const first = unfold(buildCalendar(person, event, new Date(2026, 0, 1), 1).content);
    const second = unfold(buildCalendar(person, event, new Date(2026, 0, 2), 1).content);
    expect(first.match(/UID:([^\r]+)/)?.[1]).toBe(second.match(/UID:([^\r]+)/)?.[1]);
    expect(first).toContain('应用内修改不会自动更新此日程');
  });

  it('keeps the exact UID and PRODID after the rename, so exported event IDs do not change (see docs/decisions/0003)', () => {
    const content = unfold(buildCalendar(person, event, new Date(2026, 0, 1), 1).content);
    expect(content).toContain('UID:person-one.event-one.2026@important-days.local\r\n');
    expect(content).toContain('PRODID:-//Important Days//Desktop 1.0//ZH-CN\r\n');
  });

  it('reports the actual export cutoff near the supported year boundary', () => {
    const result = buildCalendar(person, { ...event, calendar: 'solar', month: 12, day: 31 }, new Date(2099, 0, 1), 10);
    expect(result.eventCount).toBe(2);
    expect(result.throughYear).toBe(2100);
    expect(result.content).not.toContain('DTSTART;VALUE=DATE:2101');
  });
});
