import { describe, expect, it } from 'vitest';
import { dayOptions, draftProblem, hasDate, monthOptions, normalizeReminder, titleForKind, UNSET, withCalendar, withMonth } from '../src/renderer/event-form';
import { newEvent } from '../src/renderer/PersonEditor';
import type { ImportantEvent, Person } from '../src/shared/types';

const event = (patch: Partial<ImportantEvent> = {}): ImportantEvent => ({ ...newEvent(), month: 3, day: 15, ...patch });
const person = (events: ImportantEvent[], name = '虚构亲友'): Person => ({ id: 'p', name, relationship: '', notes: '', tone: 'sage', events });

describe('person editor date fields', () => {
  it('starts a new day without a date instead of today', () => {
    const fresh = newEvent();
    expect(fresh.month).toBe(UNSET);
    expect(fresh.day).toBe(UNSET);
    expect(hasDate(fresh)).toBe(false);
  });

  it('lists only the days a solar month can have, allowing February 29 when the year is unknown', () => {
    expect(dayOptions('solar', 2)).toHaveLength(29);
    expect(dayOptions('solar', 4)).toHaveLength(30);
    expect(dayOptions('solar', 1)).toHaveLength(31);
    expect(dayOptions('solar', UNSET)).toHaveLength(31);
  });

  it('uses traditional lunar names for months and days', () => {
    expect(monthOptions('lunar').map(option => option.label)).toEqual(expect.arrayContaining(['正月', '冬月', '腊月']));
    expect(monthOptions('lunar')[10]).toEqual({ value: 11, label: '冬月' });
    expect(monthOptions('solar')[10]).toEqual({ value: 11, label: '11 月' });
    const days = dayOptions('lunar', 12);
    expect(days).toHaveLength(30);
    expect(days[0].label).toBe('初一');
    expect(days[29].label).toBe('三十');
  });

  it('clears a day the new month or calendar cannot have instead of moving it to another date', () => {
    expect(withMonth(event({ month: 1, day: 31 }), 4)).toEqual({ month: 4, day: UNSET });
    expect(withMonth(event({ month: 1, day: 30 }), 4)).toEqual({ month: 4, day: 30 });
    expect(withCalendar(event({ calendar: 'lunar', month: 2, day: 30 }), 'solar')).toEqual({ calendar: 'solar', isLeapMonth: false, day: UNSET });
    expect(withCalendar(event({ month: 1, day: 31 }), 'lunar')).toEqual({ calendar: 'lunar', day: UNSET });
    expect(withCalendar(event({ month: 1, day: 30 }), 'lunar')).toEqual({ calendar: 'lunar', day: 30 });
  });

  it('only replaces a default title when the kind changes', () => {
    expect(titleForKind('生日', 'anniversary')).toBe('纪念日');
    expect(titleForKind('', 'birthday')).toBe('生日');
    expect(titleForKind('纪念日', 'custom')).toBe('');
    expect(titleForKind('第一次见面', 'birthday')).toBe('第一次见面');
  });
});

describe('person editor save check', () => {
  it('asks for a missing month or day and points at that day', () => {
    const missing = { ...newEvent(), id: 'missing' };
    expect(draftProblem(person([missing]))).toEqual({ message: '请为「生日」选好月和日。', eventId: 'missing' });
    expect(draftProblem(person([event({ day: UNSET })]))?.message).toBe('请为「生日」选好月和日。');
    expect(draftProblem(person([event()]))).toBeUndefined();
  });

  it('rejects a cleared or invalid custom day count instead of silently reminding on the day', () => {
    const cleared = event({ id: 'cleared', reminder: { enabled: true, channel: 'system', daysBefore: Number.NaN, time: '09:00' } });
    expect(draftProblem(person([cleared]))).toEqual({ message: '「生日」的提前天数请填 0–365 的整数。', eventId: 'cleared' });
    expect(draftProblem(person([event({ reminder: { enabled: true, channel: 'system', daysBefore: 2.5, time: '09:00' } })]))).toBeDefined();
    expect(draftProblem(person([event({ reminder: { enabled: true, channel: 'system', daysBefore: 0, time: '09:00' } })]))).toBeUndefined();
  });

  it('keeps the existing name and title checks', () => {
    expect(draftProblem(person([event()], ' '))?.message).toBe('先写下这位亲友的名字吧。');
    expect(draftProblem(person([event({ title: ' ' })]))?.message).toBe('请为每一个日子填写名称。');
  });

  it('gives a switched-off reminder a valid day count before saving', () => {
    const off = event({ reminder: { enabled: false, channel: 'system', daysBefore: Number.NaN, time: '09:00' } });
    expect(draftProblem(person([off]))).toBeUndefined();
    expect(normalizeReminder(off).reminder.daysBefore).toBe(7);
    const kept = event({ reminder: { enabled: false, channel: 'system', daysBefore: 15, time: '09:00' } });
    expect(normalizeReminder(kept)).toBe(kept);
  });
});
