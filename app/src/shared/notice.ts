import { parseLocalDate } from './calendar';
import type { ImportantEvent, Occurrence, Person } from './types';

const MAX_LIKES = 60;
const visibleCharacters = new Intl.Segmenter('zh-CN', { granularity: 'grapheme' });

/** The first line of TA 的喜好, the only part shown in lists, notifications and the calendar. Left empty, nothing is shown: the lines below are private. */
export function firstLine(text: string): string {
  // Every character macOS treats as a new line.
  return text.split(/[\n-\r\u0085\u2028\u2029]/, 1)[0].trim();
}

/** 「TA 的喜好：…」, cut to what a notification can show; empty when nothing is written down. */
export function likesLine(person: Person): string {
  const characters = Array.from(visibleCharacters.segment(firstLine(person.notes)), part => part.segment);
  const likes = characters.slice(0, MAX_LIKES).join('') + (characters.length > MAX_LIKES ? '…' : '');
  return likes && `TA 的喜好：${likes}`;
}

export function noticeText(person: Person, event: ImportantEvent, occurrence: Occurrence): { title: string; body: string } {
  const days = occurrence.daysUntil;
  const countdown = days === 0 ? '今天' : days === 1 ? '明天' : `还有 ${days} 天`;
  const date = parseLocalDate(occurrence.date).toLocaleDateString('zh-CN', { month: 'long', day: 'numeric', weekday: 'short' });
  const likes = likesLine(person);
  return {
    title: `${person.name} · ${event.title}`,
    body: `${countdown}，${date}${likes && `\n${likes}`}`,
  };
}
