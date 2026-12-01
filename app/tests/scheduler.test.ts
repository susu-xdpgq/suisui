import { describe, expect, it } from 'vitest';
import { dueNotifications, notificationKey } from '../src/main/scheduler';
import { getOccurrences } from '../src/shared/calendar';
import type { AppData, ImportantEvent, Person } from '../src/shared/types';

const event: ImportantEvent = {
  id: 'sample-birthday', title: '生日', kind: 'birthday', calendar: 'solar', month: 10, day: 22,
  isLeapMonth: false, leapMonthPolicy: 'regular', leapDayPolicy: 'feb28',
  reminder: { enabled: true, channel: 'system', daysBefore: 7, time: '09:00' },
};
const person: Person = { id: 'sample-person', name: '示例小满', relationship: '朋友', notes: '虚构资料', tone: 'sage', events: [event] };
const dataWith = (events: ImportantEvent[] = [structuredClone(event)]): AppData => ({ schemaVersion: 1, people: [{ ...person, events }], notificationHistory: {} });
const now = new Date(2026, 9, 15, 9, 0, 10);
const justBefore = new Date(2026, 9, 15, 8, 59, 55);

describe('quiet one-time system reminders', () => {
  it('emits only the selected system channel, never calendar or disabled reminders', () => {
    const data = dataWith([
      event,
      { ...event, id: 'calendar-event', reminder: { ...event.reminder, channel: 'calendar' } },
      { ...event, id: 'disabled-event', reminder: { ...event.reminder, enabled: false } },
    ]);
    const due = dueNotifications(data, now, justBefore);
    expect(due).toHaveLength(1);
    expect(due[0].event.id).toBe(event.id);
    expect(due[0].occurrence).toMatchObject({ date: '2026-10-22', daysUntil: 7 });
    expect(due[0].trigger).toEqual(new Date(2026, 9, 15, 9));
  });

  it('fires at the configured minute once and does not run before that time', () => {
    const data = dataWith();
    expect(dueNotifications(data, new Date(2026, 9, 15, 8, 59, 59), justBefore)).toEqual([]);
    const trigger = new Date(2026, 9, 15, 9);
    expect(dueNotifications(data, trigger, justBefore)).toHaveLength(1);
    expect(dueNotifications(data, now, trigger)).toEqual([]);
  });

  it('suppresses the same receipt even after restarting and checking an overlapping interval', () => {
    const data = dataWith();
    const [first] = dueNotifications(data, now, justBefore);
    data.notificationHistory[first.key] = now.toISOString();
    const reopened = JSON.parse(JSON.stringify(data)) as AppData;
    expect(dueNotifications(reopened, now, justBefore)).toEqual([]);
  });

  it('does not resend because the person name, notes or export metadata changed', () => {
    const data = dataWith();
    const [first] = dueNotifications(data, now, justBefore);
    data.notificationHistory[first.key] = now.toISOString();
    data.people[0].name = '修改后的示例姓名';
    data.people[0].notes = '新增喜好备注';
    data.people[0].events[0].title = '我的生日';
    data.people[0].events[0].calendarExport = { at: now.toISOString(), throughYear: 2035 };
    expect(dueNotifications(data, now, justBefore)).toEqual([]);
  });

  it('recalculates edited dates and lead times instead of keeping the old schedule', () => {
    const data = dataWith();
    data.people[0].events[0].day = 23;
    expect(dueNotifications(data, now, justBefore)).toEqual([]);
    data.people[0].events[0].reminder.daysBefore = 8;
    expect(dueNotifications(data, now, justBefore)).toHaveLength(1);
    data.people[0].events[0].reminder.channel = 'calendar';
    expect(dueNotifications(data, now, justBefore)).toEqual([]);
  });

  it('handles a reminder in December for the following January without using this year twice', () => {
    const data = dataWith([{ ...event, month: 1, day: 5, reminder: { ...event.reminder, daysBefore: 15 } }]);
    const due = dueNotifications(data, new Date(2026, 11, 21, 9, 0, 10), new Date(2026, 11, 21, 8, 59, 55));
    expect(due).toHaveLength(1);
    expect(due[0].occurrence).toMatchObject({ date: '2027-01-05', daysUntil: 15 });
  });

  it('finds a late lunar-year birthday whose reminder and Gregorian date cross a year boundary', () => {
    const data = dataWith([{ ...event, calendar: 'lunar', month: 12, day: 1, reminder: { ...event.reminder, daysBefore: 30 } }]);
    const due = dueNotifications(data, new Date(2025, 11, 20, 9, 0, 10), new Date(2025, 11, 20, 8, 59, 55));
    expect(due).toHaveLength(1);
    expect(due[0].occurrence).toMatchObject({ date: '2026-01-19', sourceYear: 2025, daysUntil: 30 });
  });

  it('does not replay reminders missed during a long sleep', () => {
    const data = dataWith();
    expect(dueNotifications(data, new Date(2026, 9, 15, 12), new Date(2026, 9, 14, 8))).toEqual([]);
    expect(dueNotifications(data, new Date(2026, 9, 16, 9), new Date(2026, 9, 14, 8))).toEqual([]);
  });

  it('does not catch up past reminders when startup establishes its first check time', () => {
    const data = dataWith();
    const startup = new Date(2026, 9, 15, 9, 0, 5);
    expect(dueNotifications(data, new Date(2026, 9, 15, 9, 0, 20), startup)).toEqual([]);
  });

  it('assigns different stable receipts to later years but keeps a receipt after changing the time', () => {
    const occurrences = getOccurrences(event, new Date(2026, 9, 1), 2);
    expect(occurrences).toHaveLength(2);
    const key = notificationKey(person, event, occurrences[0]);
    expect(key).toMatch(/^[a-f0-9]{64}$/);
    expect(notificationKey(person, event, occurrences[1])).not.toBe(key);
    expect(notificationKey(person, { ...event, reminder: { ...event.reminder, time: '10:00' } }, occurrences[0])).toBe(key);
  });
});

it('uses the one-time override for both scheduling and the exported alarm', async () => {
  const { buildCalendar } = await import('../src/shared/ics');
  const { parseBackup } = await import('../src/shared/validation');
  const date = new Date(2026, 9, 22, 9, 0, 5);
  const data = parseBackup(dataWith([{ ...event, sameDayOverrideDate: '2026-10-22' }]));
  const savedEvent = data.people[0].events[0];
  const due = dueNotifications(data, date, new Date(date.getTime() - 10000));
  expect(due).toHaveLength(1);
  const exported = buildCalendar(person, savedEvent, new Date(2026, 9, 20), 2);
  const timestamps = [new Date(2026, 9, 22, 9), new Date(2027, 9, 15, 9)];
  for (const time of timestamps) {
    expect(exported.content).toContain('TRIGGER;VALUE=DATE-TIME:' + time.toISOString().replace(/[-:]/g, '').replace('.000',''));
  }
});
