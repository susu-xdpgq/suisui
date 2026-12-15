export type Tone = 'sage' | 'rose' | 'sand' | 'blue' | 'lavender';
export type ReminderChannel = 'system' | 'calendar';
export interface ImportantEvent {
  id: string;
  title: string;
  kind: 'birthday' | 'anniversary' | 'custom';
  calendar: 'solar' | 'lunar';
  month: number;
  day: number;
  year?: number;
  isLeapMonth: boolean;
  leapMonthPolicy: 'regular' | 'skip';
  leapDayPolicy: 'feb28' | 'mar1';
  reminder: { enabled: boolean; channel: ReminderChannel; daysBefore: number; time: string };
  sameDayOverrideDate?: string;
  calendarExport?: { at: string; throughYear: number };
}
export interface Person {
  id: string;
  name: string;
  relationship: string;
  notes: string;
  tone: Tone;
  events: ImportantEvent[];
}
export interface AppData {
  schemaVersion: 1;
  people: Person[];
  notificationHistory: Record<string, string>;
}
export interface Occurrence {
  date: string;
  sourceYear: number;
  daysUntil: number;
  age?: number;
  adjusted: boolean;
  adjustmentNote?: string;
}
/** Lunar or solar year of an event → when its latest reminder was handed to the system. */
export type ReminderReceipts = Record<number, string>;
/** Somewhere a 「岁岁」 calendar can be made (an account) or already is (a calendar). */
export interface CalendarPlace { kind: 'account' | 'calendar'; id: string; name: string; where: 'icloud' | 'local' | 'other' }
export interface CalendarStatus {
  /** off: never connected on this computer. missing: the 「岁岁」 calendar is gone from the Calendar app. */
  state: 'off' | 'ok' | 'permission' | 'missing' | 'failed';
  /** The system will not ask again; only System Settings can allow it now. */
  denied: boolean;
  place?: Pick<CalendarPlace, 'name' | 'where'>;
  /** What was found in the calendar when it was last read back; absent until then. */
  written?: { days: number; throughYear: number };
  /** Days added or removed by the latest check. */
  changed?: number;
}
export type CalendarConnection = { step: 'done' } | { step: 'denied' } | { step: 'choose'; places: CalendarPlace[] };
export interface AppInfo {
  version: string;
  platform: string;
  dataPath: string;
  notificationSupported: boolean;
  testMode: boolean;
  reminderError?: string;
  receipts: Record<string, ReminderReceipts>;
  /** Events whose next day is still ahead but whose reminder time passed without a notification. */
  missed: string[];
  /** Only where this app writes the system calendar itself (macOS). */
  calendar?: CalendarStatus;
}
export interface FileResult {
  status: 'saved' | 'cancelled';
  path?: string;
  throughYear?: number;
  eventCount?: number;
}
export interface DesktopAPI {
  getState(): Promise<AppData>;
  savePeople(people: Person[]): Promise<AppData>;
  getInfo(): Promise<AppInfo>;
  exportCalendar(personId: string, eventId: string): Promise<FileResult>;
  openExportedCalendar(): Promise<void>;
  /** May bring up the system's permission window. `create` allows making or taking over a calendar. */
  connectCalendar(create: boolean, placeId?: string): Promise<CalendarConnection>;
  /** Resolves once everything saved so far has been checked against the calendar. */
  calendarSettled(): Promise<CalendarStatus | undefined>;
  openCalendarSettings(): Promise<void>;
  exportBackup(): Promise<FileResult>;
  importBackup(): Promise<{ status: 'imported' | 'cancelled'; data?: AppData }>;
  testNotification(): Promise<{ supported: boolean }>;
}
declare global { interface Window { importantDays: DesktopAPI } }
