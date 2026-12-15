import { createHash } from 'node:crypto';
import type { AppData, ImportantEvent, Occurrence, Person, ReminderReceipts } from '../shared/types';
import { getOccurrences, getReminderDate, nextOccurrence } from '../shared/calendar';
import { isReminded } from '../shared/receipts';
/** A reminder is still delivered or retried this long after its time; later it counts as missed. */
export const RETRY_WINDOW_MS = 90_000;
export interface DueNotification { key:string;person:Person;event:ImportantEvent;occurrence:Occurrence;trigger:Date }
function legacyKey(person:Person,event:ImportantEvent,occurrence:Occurrence):string {
  // Export metadata and display notes must not change the identity of a notification.
  const schedule={personId:person.id,eventId:event.id,calendar:event.calendar,month:event.month,day:event.day,isLeapMonth:event.isLeapMonth,leapMonthPolicy:event.leapMonthPolicy,leapDayPolicy:event.leapDayPolicy,date:occurrence.date,daysBefore:event.reminder.daysBefore,time:event.reminder.time};
  return createHash('sha256').update(JSON.stringify(schedule)).digest('hex');
}
const yearKey = (person: Person, event: ImportantEvent, year: number) =>
  createHash('sha256').update(JSON.stringify([person.id, event.id, year])).digest('hex');
export function notificationKey(person: Person, event: ImportantEvent, occurrence: Occurrence): string {
  return yearKey(person, event, occurrence.sourceYear);
}
/** Receipts around now; a lunar occurrence can belong to the previous year. */
export function eventReceipts(data: AppData, person: Person, event: ImportantEvent, now: Date): ReminderReceipts {
  const receipts: ReminderReceipts = {};
  for (const offset of [-1, 0, 1, 2]) {
    const year = now.getFullYear() + offset;
    const sentAt = data.notificationHistory[yearKey(person, event, year)];
    if (sentAt) receipts[year] = sentAt;
  }
  return receipts;
}

// Keep old receipts effective when a user changes a schedule after upgrading.
export function preserveDeliveredYears(data: AppData, now = new Date()): void {
  if (!Object.keys(data.notificationHistory).length) return;
  for (const person of data.people) for (const event of person.events) {
    for (const occurrence of getOccurrences(event, now, 2)) {
      const receipt = data.notificationHistory[legacyKey(person, event, occurrence)];
      if (receipt) data.notificationHistory[notificationKey(person, event, occurrence)] ??= receipt;
    }
  }
}
export function dueNotifications(data:AppData,now:Date,lastCheck:Date):DueNotification[] {
  // Sleeping or closed apps do not emit a burst of historical reminders on return.
  const after=Math.max(lastCheck.getTime(),now.getTime()-RETRY_WINDOW_MS);
  const due:DueNotification[]=[];
  for(const person of data.people) for(const event of person.events) {
    if(!event.reminder.enabled || event.reminder.channel!=='system') continue;
    for(const occurrence of getOccurrences(event,now,2)) {
      const trigger=getReminderDate(event,occurrence);
      if(trigger.getTime()<=after || trigger.getTime()>now.getTime()) continue;
      if(!isReminded(event,occurrence,eventReceipts(data,person,event,now))) due.push({key:notificationKey(person,event,occurrence),person,event,occurrence,trigger});
    }
  }
  return due;
}
/** What the window needs to describe reminders truthfully. Nothing here sends or replays a notification. */
export function reminderStatus(data: AppData, now: Date): { receipts: Record<string, ReminderReceipts>; missed: string[] } {
  const receipts: Record<string, ReminderReceipts> = {};
  const missed: string[] = [];
  for (const person of data.people) for (const event of person.events) {
    receipts[event.id] = eventReceipts(data, person, event, now);
    if (!event.reminder.enabled || event.reminder.channel !== 'system') continue;
    const occurrence = nextOccurrence(event, now);
    if (!occurrence || isReminded(event, occurrence, receipts[event.id])) continue;
    if (now.getTime() - getReminderDate(event, occurrence).getTime() > RETRY_WINDOW_MS) missed.push(event.id);
  }
  return { receipts, missed };
}
