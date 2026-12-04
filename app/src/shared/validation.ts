import { LunarMonth } from 'lunar-typescript';
import { MAX_YEAR, MIN_YEAR, solarMonthLength } from './calendar';
import type { AppData, ImportantEvent, Person, Tone } from './types';

const UNSAFE_KEYS = new Set(['__proto__', 'prototype', 'constructor']);
const ID_PATTERN = /^[A-Za-z0-9_-]{1,100}$/;

function fail(path: string, message: string): never { throw new Error(`${path}：${message}`); }

function record(input: unknown, path: string, allowed: readonly string[]): Record<string, unknown> {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) fail(path, '应为对象');
  const proto: unknown = Object.getPrototypeOf(input);
  if (proto !== Object.prototype && proto !== null) fail(path, '对象类型无效');
  if (Object.getOwnPropertySymbols(input).length) fail(path, '不支持符号属性');
  for (const key of Object.getOwnPropertyNames(input)) {
    if (UNSAFE_KEYS.has(key) || !allowed.includes(key)) fail(path, `存在不支持的字段 ${key}`);
    const descriptor = Object.getOwnPropertyDescriptor(input, key);
    if (!descriptor || !('value' in descriptor)) fail(path, '不支持动态属性');
  }
  return input as Record<string, unknown>;
}

function arrayValue(input: unknown, path: string, limit: number): unknown[] {
  if (!Array.isArray(input) || input.length > limit || Object.getPrototypeOf(input) !== Array.prototype) {
    fail(path, `应为数组且最多 ${limit} 项`);
  }
  if (Object.getOwnPropertySymbols(input).length || Object.getOwnPropertyNames(input).length !== input.length + 1) {
    fail(path, '数组含空项或附加属性');
  }
  for (let index = 0; index < input.length; index++) {
    const descriptor = Object.getOwnPropertyDescriptor(input, String(index));
    if (!descriptor || !('value' in descriptor)) fail(path, '数组含空项或动态属性');
  }
  return input;
}

function textValue(input: unknown, path: string, max: number, required = false): string {
  if (typeof input !== 'string') fail(path, '应为文字');
  if (input.length > max) fail(path, `不能超过 ${max} 个字符`);
  if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(input)) fail(path, '含无效控制字符');
  if (required && !input.trim()) fail(path, '不能为空');
  return input;
}

function integer(input: unknown, path: string, min: number, max: number): number {
  if (typeof input !== 'number' || !Number.isInteger(input) || input < min || input > max) {
    fail(path, `应为 ${min}–${max} 的整数`);
  }
  return input;
}

function booleanValue(input: unknown, path: string): boolean {
  if (typeof input !== 'boolean') fail(path, '应为布尔值');
  return input;
}

function choice<T extends string>(input: unknown, path: string, values: readonly T[]): T {
  if (typeof input !== 'string' || !values.includes(input as T)) fail(path, '选项无效');
  return input as T;
}

function identifier(input: unknown, path: string, seen: Set<string>): string {
  if (typeof input !== 'string' || !ID_PATTERN.test(input) || UNSAFE_KEYS.has(input)) fail(path, '标识无效');
  if (seen.has(input)) fail(path, '标识重复');
  seen.add(input);
  return input;
}

function eventValue(input: unknown, path: string, seen: Set<string>): ImportantEvent {
  const value = record(input, path, ['id', 'title', 'kind', 'calendar', 'month', 'day', 'year', 'isLeapMonth', 'leapMonthPolicy', 'leapDayPolicy', 'reminder', 'calendarExport', 'sameDayOverrideDate']);
  const reminder = record(value.reminder, `${path}.reminder`, ['enabled', 'channel', 'daysBefore', 'time']);
  const result: ImportantEvent = {
    id: identifier(value.id, `${path}.id`, seen),
    title: textValue(value.title, `${path}.title`, 120, true).trim(),
    kind: choice(value.kind, `${path}.kind`, ['birthday', 'anniversary', 'custom']),
    calendar: choice(value.calendar, `${path}.calendar`, ['solar', 'lunar']),
    month: integer(value.month, `${path}.month`, 1, 12),
    day: integer(value.day, `${path}.day`, 1, 31),
    isLeapMonth: booleanValue(value.isLeapMonth, `${path}.isLeapMonth`),
    leapMonthPolicy: choice(value.leapMonthPolicy, `${path}.leapMonthPolicy`, ['regular', 'skip']),
    leapDayPolicy: choice(value.leapDayPolicy, `${path}.leapDayPolicy`, ['feb28', 'mar1']),
    reminder: {
      enabled: booleanValue(reminder.enabled, `${path}.reminder.enabled`),
      channel: choice(reminder.channel, `${path}.reminder.channel`, ['system', 'calendar']),
      daysBefore: integer(reminder.daysBefore, `${path}.reminder.daysBefore`, 0, 365),
      time: textValue(reminder.time, `${path}.reminder.time`, 5),
    },
  };
  if (!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(result.reminder.time)) fail(`${path}.reminder.time`, '请使用 HH:mm 格式的有效时间');
  if (value.year !== undefined) result.year = integer(value.year, `${path}.year`, MIN_YEAR, MAX_YEAR);
  if (result.calendar === 'solar') {
    if (result.isLeapMonth) fail(path, '公历日期不能设置农历闰月');
    if (result.day > solarMonthLength(result.month)) fail(path, `${result.month}月没有${result.day}日`);
    if (result.year !== undefined && result.day > solarMonthLength(result.month, result.year)) {
      fail(path, `${result.year}年不是闰年，没有2月29日；可以去掉年份，或改选日期`);
    }
  } else {
    if (result.day > 30) fail(path, '农历日期最多为三十');
    if (result.year !== undefined) {
      const month = LunarMonth.fromYm(result.year, result.isLeapMonth ? -result.month : result.month);
      if (!month) fail(path, '所填年份没有这个闰月');
      if (result.day > month.getDayCount()) fail(path, '所填年份的这个农历月没有三十');
    }
  }
  if (value.sameDayOverrideDate !== undefined) {
    const date = textValue(value.sameDayOverrideDate, path, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(Date.parse(date)) || new Date(date).toISOString().slice(0, 10) !== date) fail(path, '本次提醒日期无效');
    result.sameDayOverrideDate = date;
  }
  if (value.calendarExport !== undefined) {
    const exported = record(value.calendarExport, `${path}.calendarExport`, ['at', 'throughYear']);
    const at = textValue(exported.at, `${path}.calendarExport.at`, 24);
    if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(at) || !Number.isFinite(Date.parse(at)) || new Date(at).toISOString() !== at) {
      fail(`${path}.calendarExport.at`, '时间戳无效');
    }
    result.calendarExport = { at, throughYear: integer(exported.throughYear, `${path}.calendarExport.throughYear`, MIN_YEAR, MAX_YEAR) };
  }
  return result;
}

export function validatePeople(input: unknown): Person[] {
  const people = arrayValue(input, '亲友资料', 1000);
  const seen = new Set<string>();
  let eventCount = 0;
  return people.map((entry, index) => {
    const path = `第 ${index + 1} 位亲友`;
    const value = record(entry, path, ['id', 'name', 'relationship', 'notes', 'tone', 'events']);
    const events = arrayValue(value.events, `${path}.events`, 50);
    eventCount += events.length;
    if (eventCount > 10000) fail('亲友资料', '日子总数不能超过 10000');
    const id = identifier(value.id, `${path}.id`, seen);
    return {
      id,
      name: textValue(value.name, `${path}.name`, 80, true).trim(),
      relationship: textValue(value.relationship, `${path}.relationship`, 40).trim(),
      notes: textValue(value.notes, `${path}.notes`, 10000),
      tone: choice<Tone>(value.tone, `${path}.tone`, ['sage', 'rose', 'sand', 'blue', 'lavender']),
      events: events.map((event, eventIndex) => eventValue(event, `${path}的第 ${eventIndex + 1} 个日子`, seen)),
    };
  });
}

/** Import carries user data, never the sending machine's notification suppression history. */
export function parseBackup(input: unknown): AppData {
  const value = record(input, '备份', ['schemaVersion', 'people', 'notificationHistory']);
  if (value.schemaVersion !== 1) fail('备份', '不支持的数据版本');
  return { schemaVersion: 1, people: validatePeople(value.people), notificationHistory: {} };
}
