import { createHash } from 'node:crypto';
import type { AppData, ImportantEvent, Occurrence, Person } from '../shared/types';
import { getOccurrences, getReminderDate } from '../shared/calendar';
export interface DueNotification { key:string;person:Person;event:ImportantEvent;occurrence:Occurrence;trigger:Date }
function legacyKey(person:Person,event:ImportantEvent,occurrence:Occurrence):string {
  // Export metadata and display notes must not change the identity of a notification.
  const schedule={personId:person.id,eventId:event.id,calendar:event.calendar,month:event.month,day:event.day,isLeapMonth:event.isLeapMonth,leapMonthPolicy:event.leapMonthPolicy,leapDayPolicy:event.leapDayPolicy,date:occurrence.date,daysBefore:event.reminder.daysBefore,time:event.reminder.time};
  return createHash('sha256').update(JSON.stringify(schedule)).digest('hex');
}
export function notificationKey(person: Person, event: ImportantEvent, occurrence: Occurrence): string {
  return createHash('sha256').update(JSON.stringify([person.id, event.id, occurrence.sourceYear])).digest('hex');
}

// Keep old receipts effective when a user changes a schedule after upgrading.
export function preserveDeliveredYears(data: AppData, now = new Date()): void {
  if (!Object.keys(data.notificationHistory).length) return;
  for (const person of data.people) for (const event of person.events) {
    for (const occurrence of getOccurrences(event, now, 2)) {
      const receipt = data.notificationHistory[legacyKey(person, event, occurrence)];
      if (receipt) data.notificationHistory[notificationKey(person, event, occurrence)] = receipt;
    }
  }
}
export function dueNotifications(data:AppData,now:Date,lastCheck:Date):DueNotification[] {
  // Sleeping or closed apps do not emit a burst of historical reminders on return.
  const after=Math.max(lastCheck.getTime(),now.getTime()-90_000);
  const due:DueNotification[]=[];
  for(const person of data.people) for(const event of person.events) {
    if(!event.reminder.enabled || event.reminder.channel!=='system') continue;
    for(const occurrence of getOccurrences(event,now,2)) {
      const trigger=getReminderDate(event,occurrence);
      if(trigger.getTime()<=after || trigger.getTime()>now.getTime()) continue;
      const key=notificationKey(person,event,occurrence);
      if(!Object.hasOwn(data.notificationHistory,key) && !Object.hasOwn(data.notificationHistory,legacyKey(person,event,occurrence))) due.push({key,person,event,occurrence,trigger});
    }
  }
  return due;
}
