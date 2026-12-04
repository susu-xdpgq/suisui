import { describe, expect, it } from 'vitest';
import { parseBackup, validatePeople } from '../src/shared/validation';
import type { ImportantEvent, Person } from '../src/shared/types';

const event: ImportantEvent = {
  id: 'event-one', title: '生日', kind: 'birthday', calendar: 'solar', month: 2, day: 29,
  isLeapMonth: false, leapMonthPolicy: 'regular', leapDayPolicy: 'feb28',
  reminder: { enabled: true, channel: 'system', daysBefore: 7, time: '09:00' },
};
const person: Person = { id: 'person-one', name: '小满', relationship: '朋友', notes: '不喝咖啡\n喜欢茶', tone: 'sage', events: [event] };
const withEvent = (patch: Partial<ImportantEvent>): Person[] => [{ ...person, events: [{ ...event, ...patch }] }];

describe('trusted data boundary', () => {
  it('returns a clean independent object, preserving optional unknown years and private notes', () => {
    const result = validatePeople([person]);
    expect(result).toEqual([person]);
    expect(result[0]).not.toBe(person);
    expect(result[0].events[0].reminder).not.toBe(event.reminder);
    expect(result[0].events[0]).not.toHaveProperty('year');
  });

  it('rejects impossible solar dates and an explicit non-leap birth year', () => {
    expect(() => validatePeople(withEvent({ month: 4, day: 31 }))).toThrow('4月没有31日');
    expect(() => validatePeople(withEvent({ month: 2, day: 30 }))).toThrow('2月没有30日');
    expect(() => validatePeople(withEvent({ month: 2, day: 30 }))).not.toThrow('年份');
    expect(() => validatePeople(withEvent({ year: 2001 }))).toThrow('2001年不是闰年，没有2月29日');
    expect(() => validatePeople(withEvent({ year: 2000 }))).not.toThrow();
    expect(() => validatePeople(withEvent({ month: 1, day: 1, isLeapMonth: true }))).toThrow('公历日期不能');
  });

  it('checks an explicitly supplied lunar origin year including month size and leap month', () => {
    expect(() => validatePeople(withEvent({ calendar: 'lunar', year: 2025, month: 6, day: 1, isLeapMonth: true }))).not.toThrow();
    expect(() => validatePeople(withEvent({ calendar: 'lunar', year: 2026, month: 6, day: 1, isLeapMonth: true }))).toThrow('没有这个闰月');
    expect(() => validatePeople(withEvent({ calendar: 'lunar', year: 2026, month: 2, day: 30 }))).toThrow('没有三十');
    expect(() => validatePeople(withEvent({ calendar: 'lunar', month: 2, day: 30 }))).not.toThrow();
  });

  it.each(['24:00', '9:00', '09:60', 'ab:cd'])('rejects invalid time %s', (time) => {
    expect(() => validatePeople(withEvent({ reminder: { ...event.reminder, time } }))).toThrow('时间');
  });

  it.each([-1, 366, 1.5, NaN])('rejects invalid daysBefore %s', (daysBefore) => {
    expect(() => validatePeople(withEvent({ reminder: { ...event.reminder, daysBefore } }))).toThrow('整数');
  });

  it('requires globally unique IDs across people and events', () => {
    expect(() => validatePeople([person, { ...person }])).toThrow('标识重复');
    expect(() => validatePeople(withEvent({ id: person.id }))).toThrow('标识重复');
    expect(() => validatePeople([person, { ...person, id: 'second-person' }])).toThrow('标识重复');
  });

  it('rejects unexpected fields, custom prototypes, and prototype pollution input', () => {
    expect(() => validatePeople([{ ...person, extra: true }])).toThrow('不支持的字段');
    expect(() => validatePeople([Object.assign(Object.create({ name: 'inherited' }), person)])).toThrow('对象类型无效');
    const poisoned = JSON.parse(JSON.stringify(person).replace('"name":"小满"', '"name":"小满","__proto__":{"polluted":true}'));
    expect(() => validatePeople([poisoned])).toThrow('不支持的字段');
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });

  it('rejects getters without executing them', () => {
    let called = false;
    const getter = { ...person };
    Object.defineProperty(getter, 'name', { enumerable: true, get: () => { called = true; return 'secret'; } });
    expect(() => validatePeople([getter])).toThrow('动态属性');
    expect(called).toBe(false);
  });

  it('rejects sparse arrays, array getters, and hidden fields', () => {
    expect(() => validatePeople(new Array(1))).toThrow('空项');
    const array = [person];
    Object.defineProperty(array, '0', { get: () => { throw new Error('getter was executed'); } });
    expect(() => validatePeople(array)).toThrow('动态属性');
    const hidden = { ...person };
    Object.defineProperty(hidden, 'constructor', { value: {} });
    expect(() => validatePeople([hidden])).toThrow('不支持的字段');
  });

  it('rejects excessive record sizes and unsupported origin years', () => {
    expect(() => validatePeople([{ ...person, notes: 'a'.repeat(10001) }])).toThrow('不能超过');
    expect(() => validatePeople(withEvent({ year: 2101 }))).toThrow('1900–2100');
    expect(() => validatePeople(withEvent({ calendarExport: { at: '2026-02-30T00:00:00.000Z', throughYear: 2036 } }))).toThrow('时间戳无效');
  });

  it('imports only compatible application data and discards foreign notification history', () => {
    const imported = parseBackup({ schemaVersion: 1, people: [person], notificationHistory: { forged: '2026-10-22' } });
    expect(imported).toEqual({ schemaVersion: 1, people: [person], notificationHistory: {} });
    expect(() => parseBackup({ schemaVersion: 2, people: [] })).toThrow('不支持的数据版本');
  });
});
