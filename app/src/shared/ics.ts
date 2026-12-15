import { describeDate, formatLocalDate, getOccurrences, getReminderDate, parseLocalDate } from './calendar';
import type { ImportantEvent, Occurrence, Person } from './types';

function escapeText(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/\r\n|\r|\n/g, '\\n').replace(/;/g, '\\;').replace(/,/g, '\\,');
}

/** RFC 5545 §3.1: at most 75 octets per physical line, without splitting a UTF-8 code point. */
function foldLine(value: string): string {
  const encoder = new TextEncoder();
  const lines: string[] = [];
  let line = '';
  let bytes = 0;
  for (const character of value) {
    const length = encoder.encode(character).length;
    if (bytes + length > 75) {
      lines.push(line);
      line = ' ';
      bytes = 1;
    }
    line += character;
    bytes += length;
  }
  lines.push(line);
  return lines.join('\r\n');
}

function utcTimestamp(date: Date): string {
  return date.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
}

/**
 * Minutes from the all-day event's start (local midnight), because Outlook drops alarms given as an absolute time.
 * Real elapsed minutes, not days × 1440: a day can have 23 or 25 hours where clocks change.
 */
function alarmOffset(event: ImportantEvent, occurrence: Occurrence): string {
  const minutes = Math.round((getReminderDate(event, occurrence).getTime() - parseLocalDate(occurrence.date).getTime()) / 60_000);
  return `${minutes < 0 ? '-' : ''}PT${Math.abs(minutes)}M`;
}

/** A one-time, privacy-minimizing snapshot. Stable UIDs do not guarantee client-side deduplication. */
export function buildCalendar(person: Person, event: ImportantEvent, now = new Date(), years = 10): {
  content: string; throughYear: number; eventCount: number;
} {
  const occurrences = getOccurrences(event, now, years);
  if (!occurrences.length) throw new Error('所选范围内没有可导出的日期；请检查闰月规则及 1900–2100 年支持范围');
  const title = `${person.name} · ${event.title}`;
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Important Days//Desktop 1.0//ZH-CN', 'CALSCALE:GREGORIAN'];
  for (const occurrence of occurrences) {
    const end = parseLocalDate(occurrence.date);
    end.setDate(end.getDate() + 1);
    const description = [
      describeDate({ ...event, year: undefined }),
      occurrence.adjustmentNote,
      '这是一次性导出；应用内修改不会自动更新此日程。',
      event.reminder.enabled ? '请在日历中核对提醒时间。' : '未设置提醒。',
    ].filter(Boolean).join('\n');
    lines.push(
      'BEGIN:VEVENT',
      `UID:${encodeURIComponent(person.id)}.${encodeURIComponent(event.id)}.${occurrence.sourceYear}@important-days.local`,
      `DTSTAMP:${utcTimestamp(now)}`,
      `DTSTART;VALUE=DATE:${occurrence.date.replace(/-/g, '')}`,
      `DTEND;VALUE=DATE:${formatLocalDate(end).replace(/-/g, '')}`,
      `SUMMARY:${escapeText(title)}`,
      `DESCRIPTION:${escapeText(description)}`,
      'TRANSP:TRANSPARENT',
    );
    if (event.reminder.enabled) {
      lines.push('BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${escapeText(title)}`, `TRIGGER:${alarmOffset(event, occurrence)}`, 'END:VALARM');
    }
    lines.push('END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  return {
    content: `${lines.map(foldLine).join('\r\n')}\r\n`,
    throughYear: Number(occurrences[occurrences.length - 1].date.slice(0, 4)),
    eventCount: occurrences.length,
  };
}
