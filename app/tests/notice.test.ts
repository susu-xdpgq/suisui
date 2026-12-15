import { describe, expect, it } from 'vitest';
import { noticeText } from '../src/shared/notice';
import type { ImportantEvent, Occurrence, Person } from '../src/shared/types';

const event: ImportantEvent = {
  id: 'day', title: '生日', kind: 'birthday', calendar: 'solar', month: 12, day: 22,
  isLeapMonth: false, leapMonthPolicy: 'regular', leapDayPolicy: 'feb28',
  reminder: { enabled: true, channel: 'system', daysBefore: 7, time: '09:00' },
};
const person = (notes: string): Person => ({ id: 'sample', name: '小满', relationship: '朋友', notes, tone: 'rose', events: [event] });
const on = (daysUntil: number): Occurrence => ({ date: '2026-12-22', sourceYear: 2026, daysUntil, adjusted: false });

describe('notification text', () => {
  it('shows who, how soon, and the likes', () => {
    expect(noticeText(person('喜欢抹茶和手冲咖啡'), event, on(7))).toEqual({
      title: '小满 · 生日', body: '还有 7 天，12月22日周二\nTA 的喜好：喜欢抹茶和手冲咖啡',
    });
  });
  it('uses everyday words for today and tomorrow, and leaves out empty likes', () => {
    expect(noticeText(person(' \n '), event, on(0)).body).toBe('今天，12月22日周二');
    expect(noticeText(person(''), event, on(1)).body).toBe('明天，12月22日周二');
  });
  it.each(['\n', '\r\n', '\r', '\v', '\f', '\u0085', '\u2028', '\u2029'])('never shows anything after the first line, even when that one is empty (%j)', newline => {
    expect(JSON.stringify(noticeText(person(`喜欢抹茶${newline}PRIVATE`), event, on(7)))).not.toContain('PRIVATE');
    expect(noticeText(person(` ${newline}PRIVATE`), event, on(7)).body).toBe('还有 7 天，12月22日周二');
  });
  it('shortens a long first line without splitting a combined emoji', () => {
    expect(noticeText(person('👨‍👩‍👧'.repeat(200)), event, on(7)).body).toBe(`还有 7 天，12月22日周二\nTA 的喜好：${'👨‍👩‍👧'.repeat(60)}…`);
  });
});
