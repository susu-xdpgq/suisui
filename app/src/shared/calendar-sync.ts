import { alarmMinutes, describeDate, getOccurrences } from './calendar';
import { likesLine } from './notice';
import type { Person } from './types';

/** One day as it should stand in the 「岁岁」 calendar. `alarm` is in minutes from midnight of that day. */
export interface CalendarDay { date: string; title: string; notes: string; alarm: number }
/** One day as it does stand there. */
export interface StoredDay { id: string; date: string; title: string; notes: string; alarms: number[]; intact: boolean }

const YEARS = 10;
const oneLine = (text: string) => text.replace(/\s+/g, ' ').trim();
const sameText = (text: string) => text.normalize('NFC').split('\n').map(oneLine).filter(Boolean).join('\n');

/** Everything that belongs in the calendar: no birth year, relationship or further lines of TA 的喜好. */
export function desiredDays(people: Person[], now: Date): CalendarDay[] {
  return people.flatMap(person => person.events
    .filter(event => event.reminder.enabled && event.reminder.channel === 'calendar')
    .flatMap(event => getOccurrences(event, now, YEARS).map(occurrence => ({
      date: occurrence.date,
      title: oneLine(`${person.name} · ${event.title}`),
      notes: sameText([likesLine(person), event.calendar === 'lunar' ? describeDate({ ...event, year: undefined }) : '', occurrence.adjustmentNote ?? ''].join('\n')),
      alarm: alarmMinutes(event, occurrence),
    }))));
}

export interface CalendarChanges { add: CalendarDay[]; update: (CalendarDay & { id: string })[]; remove: string[] }

/**
 * The difference between the two. Each stored day can stand for one wanted day only, so a second copy is removed,
 * while two people who share a name and a birthday both keep theirs. A day that keeps its date is changed in place:
 * replacing it could ring a reminder again that already rang, and would drop alarms the person added.
 */
export function calendarChanges(wanted: CalendarDay[], stored: StoredDay[]): CalendarChanges {
  const key = (day: { date: string; title: string; notes: string }) => JSON.stringify([day.date, sameText(day.title), sameText(day.notes)]);
  const spare = new Map<string, StoredDay[]>();
  for (const day of stored) if (day.intact) spare.set(key(day), [...spare.get(key(day)) ?? [], day]);
  const kept = new Set<StoredDay>();
  const different = wanted.filter(day => {
    const match = spare.get(key(day))?.find(candidate => !kept.has(candidate) && candidate.alarms.includes(day.alarm));
    if (match) kept.add(match);
    return !match;
  });
  const add: CalendarDay[] = [];
  const update: CalendarChanges['update'] = [];
  const byDate = new Map<string, StoredDay[]>();
  for (const day of stored) if (day.intact && !kept.has(day)) byDate.set(day.date, [...byDate.get(day.date) ?? [], day]);
  // The closest match chooses first, so days that share a date do not swap events and the alarms the person added to them.
  const closeness: ((day: CalendarDay, candidate: StoredDay) => boolean)[] = [
    (day, candidate) => sameText(candidate.title) === sameText(day.title),
    (day, candidate) => candidate.alarms.includes(day.alarm) && sameText(candidate.title).split(' · ').at(-1) === day.title.split(' · ').at(-1),
    (day, candidate) => candidate.alarms.includes(day.alarm),
    () => true,
  ];
  let rest = different;
  for (const close of closeness) {
    rest = rest.filter(day => {
      const match = byDate.get(day.date)?.find(candidate => !kept.has(candidate) && close(day, candidate));
      if (match) { kept.add(match); update.push({ ...day, id: match.id }); }
      return !match;
    });
  }
  add.push(...rest);
  return { add, update, remove: [...new Set(stored.filter(day => !kept.has(day)).map(day => day.id))] };
}
