import { afterEach, describe, expect, it } from 'vitest';
import { buildCalendar } from '../src/shared/ics';
import type { ImportantEvent, Person } from '../src/shared/types';

const event: ImportantEvent = {
  id: 'event-one', title: '生日', kind: 'birthday', calendar: 'lunar', month: 1, day: 1,
  isLeapMonth: false, leapMonthPolicy: 'regular', leapDayPolicy: 'feb28',
  reminder: { enabled: true, channel: 'calendar', daysBefore: 7, time: '09:00' },
};
const person: Person = { id: 'person-one', name: '林小满', relationship: '朋友', notes: 'PRIVATE-FAVORITE-SECRET', tone: 'sage', events: [event] };
const originalTZ = process.env.TZ;
afterEach(() => { if (originalTZ === undefined) delete process.env.TZ; else process.env.TZ = originalTZ; });
const unfold = (value: string): string => value.replace(/\r\n[ \t]/g, '');

describe('one-time iCalendar export', () => {
  it('uses explicit all-day dates and a single alarm relative to the start, which Outlook keeps', () => {
    process.env.TZ = 'Asia/Shanghai';
    const exported = buildCalendar(person, event, new Date(2026, 0, 1), 1);
    expect(exported.eventCount).toBe(1);
    expect(exported.throughYear).toBe(2026);
    const content = unfold(exported.content);
    expect(content).toContain('DTSTART;VALUE=DATE:20260217\r\nDTEND;VALUE=DATE:20260218');
    expect(content).toContain('\r\nTRIGGER:-PT9540M\r\n');
    expect(content.match(/BEGIN:VALARM/g)).toHaveLength(1);
    expect(content).not.toMatch(/RRULE|REPEAT|PRIVATE-FAVORITE-SECRET/);
  });

  it.each([
    [15, '18:35', '-PT20485M'], [1, '00:00', '-PT1440M'], [1, '09:00', '-PT900M'], [1, '23:59', '-PT1M'],
    [0, '09:00', 'PT540M'], [0, '00:00', 'PT0M'], [365, '09:00', '-PT525060M'],
  ])('writes %i days before at %s as %s', (daysBefore, time, trigger) => {
    process.env.TZ = 'Asia/Shanghai';
    const content = buildCalendar(person, { ...event, reminder: { ...event.reminder, daysBefore, time } }, new Date(2026, 0, 1), 1).content;
    expect(content.match(/TRIGGER.*/g)).toEqual([`TRIGGER:${trigger}`]);
  });

  it.each([
    [3, 9, 1, '00:30', '-PT1350M'], [3, 10, 7, '09:00', '-PT9480M'], [3, 8, 0, '09:00', 'PT480M'], [11, 2, 1, '00:30', '-PT1470M'],
  ])('keeps the clock time when the clocks change around %i/%i', (month, day, daysBefore, time, trigger) => {
    process.env.TZ = 'America/New_York';
    const solar = { ...event, calendar: 'solar' as const, month, day, reminder: { ...event.reminder, daysBefore, time } };
    expect(buildCalendar(person, solar, new Date(2026, 0, 1), 1).content.match(/TRIGGER.*/g)).toEqual([`TRIGGER:${trigger}`]);
  });

  it('leaves the birth year out of the calendar but keeps the lunar date', () => {
    const content = unfold(buildCalendar(person, { ...event, year: 1994 }, new Date(2026, 0, 1), 1).content);
    expect(content).toContain('DESCRIPTION:农历 正月初一');
    expect(content).not.toContain('1994');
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
