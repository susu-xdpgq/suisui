import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { pretendCalendar, type CalendarBridge } from '../src/main/calendar-helper';
import { CalendarSync } from '../src/main/calendar-sync';
import { calendarChanges, desiredDays, type CalendarDay, type StoredDay } from '../src/shared/calendar-sync';
import type { ImportantEvent, Person } from '../src/shared/types';

const testRoot = fileURLToPath(new URL('../../scratch/test-data/', import.meta.url));
const originalTZ = process.env.TZ;
const now = new Date(2026, 11, 15, 10);
beforeEach(() => { process.env.TZ = 'Asia/Shanghai'; vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(now); });
afterEach(() => { vi.useRealTimers(); if (originalTZ === undefined) delete process.env.TZ; else process.env.TZ = originalTZ; });

const day = (patch: Partial<ImportantEvent> = {}): ImportantEvent => ({
  id: 'day', title: '生日', kind: 'birthday', calendar: 'solar', month: 3, day: 8, isLeapMonth: false, leapMonthPolicy: 'regular', leapDayPolicy: 'feb28',
  reminder: { enabled: true, channel: 'calendar', daysBefore: 7, time: '09:00' }, ...patch,
});
const person = (patch: Partial<Person> = {}): Person => ({ id: 'one', name: '小满', relationship: '私密关系', notes: '喜欢抹茶\n第二行不进日历', tone: 'sage', events: [day()], ...patch });
let serial = 0;
const stored = (days: CalendarDay[]): StoredDay[] => days.map(({ alarm, ...rest }) => ({ ...rest, id: `s${serial++}`, alarms: [alarm], intact: true }));

describe('what belongs in the calendar', () => {
  it('writes ten years of single days with the first line of the likes and nothing more private', () => {
    const days = desiredDays([person({ events: [day({ year: 1994 })] })], now);
    expect(days).toHaveLength(10);
    expect(days[0]).toEqual({ date: '2027-03-08', title: '小满 · 生日', notes: 'TA 的喜好：喜欢抹茶', alarm: -9540 });
    expect(days[9].date).toBe('2036-03-08');
    expect(JSON.stringify(days)).not.toMatch(/1994|私密关系|第二行/);
  });
  it('converts lunar days every year and says which lunar day it is', () => {
    const days = desiredDays([person({ notes: '', events: [day({ calendar: 'lunar', month: 1, day: 1 })] })], now);
    expect(days.slice(0, 2).map(item => item.date)).toEqual(['2027-02-06', '2028-01-26']);
    expect(days[0].notes).toBe('农历 正月初一');
  });
  it('leaves out days that use system notifications or no reminder', () => {
    const off = { enabled: false, channel: 'calendar' as const, daysBefore: 7, time: '09:00' };
    expect(desiredDays([person({ events: [day({ reminder: off }), day({ reminder: { ...off, enabled: true, channel: 'system' } })] })], now)).toEqual([]);
  });
  it('moves only this time to the day itself', () => {
    expect(desiredDays([person({ events: [day({ sameDayOverrideDate: '2027-03-08' })] })], now).map(item => item.alarm).slice(0, 2)).toEqual([540, -9540]);
  });
  it('keeps the clock time across a change of clocks', () => {
    process.env.TZ = 'America/New_York';
    // 2027-03-14 is the day clocks move forward, so the week before has one hour less.
    expect(desiredDays([person({ events: [day({ month: 3, day: 15 })] })], now)[0].alarm).toBe(-9480);
  });
});

describe('the difference with the calendar', () => {
  const wanted = () => desiredDays([person()], now);
  const same = { add: [], update: [], remove: [] };
  it('changes nothing the second time', () => {
    expect(calendarChanges(wanted(), stored(wanted()))).toEqual(same);
  });
  it.each<[string, Person]>([
    ['name', person({ name: '小满满' })], ['first likes line', person({ notes: '改喝咖啡了' })], ['day title', person({ events: [day({ title: '相识' })] })],
    ['reminder', person({ events: [day({ reminder: { enabled: true, channel: 'calendar', daysBefore: 15, time: '09:00' } })] })],
  ])('changes all ten days in place after changing the %s', (_what, changed) => {
    const old = stored(wanted());
    const next = desiredDays([changed], now);
    expect(calendarChanges(next, old)).toEqual({ add: [], remove: [], update: next.map((item, index) => ({ ...item, id: old[index].id })) });
  });
  it('keeps the right event when a person is renamed and one of two days on the same date is removed', () => {
    const met = day({ id: 'met', title: '相识纪念日', reminder: { enabled: true, channel: 'calendar', daysBefore: 7, time: '10:00' } });
    const old = stored(desiredDays([person({ events: [day(), met] })], now)).map(item => item.title.includes('相识') ? { ...item, alarms: [...item.alarms, -60] } : item);
    const changes = calendarChanges(desiredDays([person({ name: '新名字', events: [met] })], now), old);
    expect(changes.update).toHaveLength(10);
    expect(changes.update.every(item => old.find(before => before.id === item.id)!.title.includes('相识'))).toBe(true);
    expect(changes.remove).toEqual(old.filter(item => item.title.includes('生日')).map(item => item.id));
  });
  it('moves to a new date without leaving the old one behind', () => {
    const old = stored(wanted());
    expect(calendarChanges(desiredDays([person({ events: [day({ day: 9 })] })], now), old)).toMatchObject({ add: { length: 10 }, update: [], remove: old.map(item => item.id) });
  });
  it('does not swap two people who share a date', () => {
    const both = (notes: string) => desiredDays([person({ id: 'two', name: '阿远', notes }), person({ notes })], now);
    const old = stored(desiredDays([person(), person({ id: 'two', name: '阿远' })], now));
    const changes = calendarChanges(both('新的喜好'), old);
    expect(changes.update).toHaveLength(20);
    expect(changes.update.every(item => old.find(before => before.id === item.id)!.title === item.title)).toBe(true);
  });
  it('ignores further lines of the likes and the relationship', () => {
    expect(calendarChanges(desiredDays([person({ notes: '喜欢抹茶\n别的', relationship: '同事' })], now), stored(wanted()))).toEqual(same);
  });
  it('removes a second copy but keeps two people who share a name and a birthday', () => {
    const old = stored([...wanted(), ...wanted()]);
    expect(calendarChanges(wanted(), old).remove).toHaveLength(10);
    expect(calendarChanges(desiredDays([person(), person({ id: 'two' })], now), old)).toEqual(same);
  });
  it('puts back what was edited in the Calendar app, but leaves an extra alarm or a snooze alone', () => {
    const [first, ...rest] = stored(wanted());
    expect(calendarChanges(wanted(), [{ ...first, alarms: [-9540, -60] }, ...rest])).toEqual(same);
    for (const edited of [{ ...first, title: '改过' }, { ...first, notes: `${first.notes}\n买蛋糕` }, { ...first, alarms: [] }]) {
      expect(calendarChanges(wanted(), [edited, ...rest])).toEqual({ add: [], update: [{ ...wanted()[0], id: first.id }], remove: [] });
    }
    for (const edited of [{ ...first, date: '2027-03-09' }, { ...first, intact: false }]) {
      expect(calendarChanges(wanted(), [edited, ...rest])).toEqual({ add: [wanted()[0]], update: [], remove: [first.id] });
    }
  });
});

async function setup(people: Person[], hasData = true, directory?: string, wrap: (bridge: CalendarBridge) => CalendarBridge = bridge => bridge) {
  await mkdir(testRoot, { recursive: true });
  const folder = directory ?? await mkdtemp(join(testRoot, 'calendar-'));
  const file = join(folder, 'fake-calendar.json');
  const state = { people };
  const sync = new CalendarSync(wrap(pretendCalendar(file)), folder, '岁岁', () => state.people);
  await sync.initialize(hasData); await sync.settled();
  const calendar = async () => JSON.parse(await readFile(file, 'utf8'));
  const edit = async (change: (calendar: any) => void) => { const value = await calendar().catch(() => ({})); change(value); await writeFile(file, JSON.stringify(value)); };
  const save = async (next: Person[]) => { state.people = next; void sync.sync(); return sync.settled(); };
  return { folder, sync, calendar, edit, save };
}

describe('keeping the calendar up to date', () => {
  it('writes nothing before the person agrees, then asks which account when there are two', async () => {
    const run = await setup([person()]);
    expect(run.sync.status).toEqual({ state: 'off', denied: false });
    const choice = await run.sync.connect(true);
    expect(choice).toMatchObject({ step: 'choose', places: [{ where: 'icloud' }, { where: 'local' }] });
    expect((await run.calendar()).calendars ?? []).toEqual([]);
    expect(await run.sync.connect(true, 'cloud')).toEqual({ step: 'done' });
    expect(run.sync.status).toMatchObject({ state: 'ok', place: { name: 'iCloud' }, written: { days: 10, throughYear: 2036 } });
    expect((await run.calendar()).calendars[0].days).toHaveLength(10);
  });
  it('goes straight ahead with a single account', async () => {
    const run = await setup([person()]);
    await run.edit(value => { value.accounts = [{ id: 'mac', name: 'Default', where: 'local' }]; });
    expect(await run.sync.connect(true)).toEqual({ step: 'done' });
    expect(run.sync.status).toMatchObject({ state: 'ok', place: { where: 'local' } });
  });
  it('does not pile up over twenty saves, follows a new date, and leaves the past and other events alone', async () => {
    const run = await setup([person()]); await run.sync.connect(true, 'cloud');
    for (let count = 0; count < 20; count++) await run.save([person({ relationship: String(count) })]);
    expect(run.sync.status.changed).toBe(0);
    await run.edit(value => value.calendars[0].days.push({ id: 'past', date: '2026-03-08', title: '小满 · 生日', notes: '', alarms: [-9540], intact: true }));
    await run.save([person({ events: [day({ day: 20 })] })]);
    const dates = (await run.calendar()).calendars[0].days.map((item: StoredDay) => item.date);
    expect(dates).toHaveLength(11);
    expect(dates.filter((date: string) => date.endsWith('-03-08'))).toEqual(['2026-03-08']);
    await run.save([]);
    expect((await run.calendar()).calendars[0].days.map((item: StoredDay) => item.id)).toEqual(['past']);
  });
  it('keeps an alarm the person added when something else about the day changes', async () => {
    const run = await setup([person()]); await run.sync.connect(true, 'cloud');
    await run.edit(value => { value.calendars[0].days[0].alarms = [-9540, -60]; });
    const id = (await run.calendar()).calendars[0].days[0].id;
    await run.save([person({ notes: '想要耳机' })]);
    expect((await run.calendar()).calendars[0].days[0]).toMatchObject({ id, notes: 'TA 的喜好：想要耳机', alarms: [-9540, -60] });
  });
  it('adds one more year as time goes on', async () => {
    const run = await setup([person()]); await run.sync.connect(true, 'cloud');
    vi.setSystemTime(new Date(2027, 2, 9, 0, 0, 10));
    void run.sync.sync();
    expect(await run.sync.settled()).toMatchObject({ changed: 1, written: { days: 10, throughYear: 2037 } });
    expect((await run.calendar()).calendars[0].days).toHaveLength(11);
  });
  it('remembers the calendar after a restart and finishes what was cut short', async () => {
    const run = await setup([person()]); await run.sync.connect(true, 'cloud');
    await run.edit(value => value.calendars[0].days.splice(3));
    const again = await setup([person()], true, run.folder);
    expect(again.sync.status).toMatchObject({ state: 'ok', changed: 7, written: { days: 10 } });
  });
  it('does not revive the old link when it could not be dropped right away', async () => {
    const run = await setup([person()]); await run.sync.connect(true, 'cloud');
    const link = join(run.folder, 'calendar-link.json'); const saved = await readFile(link, 'utf8');
    // A folder in its place makes both reading and replacing the file fail.
    await rm(link); await mkdir(link);
    const again = await setup([], false, run.folder);
    expect(again.sync.status.state).toBe('off');
    await rm(link, { recursive: true }); await writeFile(link, saved);
    await again.save([person({ events: [] })]);
    const third = await setup([person({ events: [] })], true, run.folder);
    expect(third.sync.status.state).toBe('off');
    expect((await third.calendar()).calendars[0].days).toHaveLength(10);
  });
  it('keeps the calendar when the data file is gone, and asks before taking it over', async () => {
    const run = await setup([person()]); await run.sync.connect(true, 'cloud');
    const again = await setup([], false, run.folder);
    expect(again.sync.status.state).toBe('off');
    await again.save([person({ name: '新朋友' })]);
    expect((await again.calendar()).calendars[0].days[0].title).toBe('小满 · 生日');
    // Nor at the start after that, when a new data file exists.
    const third = await setup([person({ events: [] })], true, run.folder);
    expect(third.sync.status.state).toBe('off');
    expect((await third.calendar()).calendars[0].days).toHaveLength(10);
    expect(await again.sync.connect(true)).toMatchObject({ step: 'choose', places: [{ kind: 'calendar', where: 'icloud' }] });
    await again.sync.connect(true, (await again.calendar()).calendars[0].id);
    const { calendars } = await again.calendar();
    expect(calendars).toHaveLength(1);
    expect(new Set(calendars[0].days.map((item: StoredDay) => item.title))).toEqual(new Set(['新朋友 · 生日']));
  });
  it('does not quietly rebuild a calendar that was deleted', async () => {
    const run = await setup([person()]); await run.sync.connect(true, 'cloud');
    await run.edit(value => { value.calendars = []; });
    expect(await run.save([person({ name: '小满满' })])).toMatchObject({ state: 'missing', place: { name: 'iCloud' } });
    await run.sync.connect(false);
    expect((await run.calendar()).calendars).toEqual([]);
    await run.sync.connect(true, 'cloud');
    expect(run.sync.status).toMatchObject({ state: 'ok', written: { days: 10 } });
  });
  it('says so when access is refused or taken away, and catches up once it is back', async () => {
    const run = await setup([person()]);
    await run.edit(value => { value.answer = 'denied'; });
    expect(await run.sync.connect(true)).toEqual({ step: 'denied' });
    expect(run.sync.status).toEqual({ state: 'off', denied: true });
    await run.edit(value => { value.access = 'allowed'; });
    await run.sync.connect(true, 'cloud');
    await run.edit(value => { value.access = 'ask'; value.answer = 'allowed'; });
    expect(await run.save([person({ events: [day({ day: 9 })] })])).toMatchObject({ state: 'permission', denied: false });
    expect(await run.sync.connect(false)).toEqual({ step: 'done' });
    expect(run.sync.status).toMatchObject({ state: 'ok', changed: 20 });
  });
  it('does not call it done when the calendar did not keep what was written', async () => {
    const run = await setup([person()], true, undefined, bridge => ({ ...bridge, apply: async () => {} }));
    await run.sync.connect(true, 'cloud');
    expect(run.sync.status.state).toBe('failed');
  });
  it('uses the latest save when several come in a row', async () => {
    const run = await setup([person()]); await run.sync.connect(true, 'cloud');
    void run.save([person({ name: '甲' })]); void run.save([person({ name: '乙' })]);
    await run.save([person({ name: '丙' })]);
    expect(new Set((await run.calendar()).calendars[0].days.map((item: StoredDay) => item.title))).toEqual(new Set(['丙 · 生日']));
  });
});
