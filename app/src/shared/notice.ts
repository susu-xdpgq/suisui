import { parseLocalDate } from './calendar';
import type { ImportantEvent, Occurrence, Person } from './types';

const MAX_LIKES = 60;
const visibleCharacters = new Intl.Segmenter('zh-CN', { granularity: 'grapheme' });

/** The first non-empty line of TA 的喜好: the only part shown in lists and notifications. */
export function firstLine(text: string): string {
  return text.split('\n').map(line => line.trim()).find(Boolean) ?? '';
}

export function noticeText(person: Person, event: ImportantEvent, occurrence: Occurrence): { title: string; body: string } {
  const days = occurrence.daysUntil;
  const countdown = days === 0 ? '今天' : days === 1 ? '明天' : `还有 ${days} 天`;
  const date = parseLocalDate(occurrence.date).toLocaleDateString('zh-CN', { month: 'long', day: 'numeric', weekday: 'short' });
  const characters = Array.from(visibleCharacters.segment(firstLine(person.notes)), part => part.segment);
  const likes = characters.slice(0, MAX_LIKES).join('') + (characters.length > MAX_LIKES ? '…' : '');
  return {
    title: `${person.name} · ${event.title}`,
    body: `${countdown}，${date}${likes && `\nTA 的喜好：${likes}`}`,
  };
}
