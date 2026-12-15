import { spawn } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import type { CalendarChanges, StoredDay } from '../shared/calendar-sync';
import type { CalendarPlace } from '../shared/types';
import { writeAtomic } from './storage';

export type CalendarAccess = 'allowed' | 'ask' | 'denied';
/** access: not allowed. missing: calendar gone. refused: the account takes no new calendar. */
export class CalendarError extends Error { constructor(readonly reason: string) { super(reason); } }
export interface CalendarBridge {
  status(): Promise<CalendarAccess>;
  /** May bring up the system's permission window. */
  accounts(title: string): Promise<{ access: CalendarAccess; accounts: CalendarPlace[]; calendars: CalendarPlace[] }>;
  create(accountId: string, title: string): Promise<string>;
  /** Days added by this app on or after `from`. */
  read(calendarId: string, from: string): Promise<StoredDay[]>;
  apply(calendarId: string, changes: CalendarChanges): Promise<void>;
}

const MINUTE = 60_000;

/** The Swift program that talks to macOS Calendar, one run per command. */
export function nativeCalendar(program: string): CalendarBridge {
  const run = (command: string, request: object, timeout = 3 * MINUTE) => new Promise<any>((resolve, reject) => {
    const child = spawn(program, [command], { timeout, stdio: ['pipe', 'pipe', 'ignore'] });
    let output = '';
    child.stdout.setEncoding('utf8').on('data', text => { output += text; });
    child.on('error', () => reject(new CalendarError('failed')));
    child.on('close', () => {
      try { const answer = JSON.parse(output); if (answer.error) throw new CalendarError(answer.error); resolve(answer); }
      catch (error) { reject(error instanceof CalendarError ? error : new CalendarError('failed')); }
    });
    child.stdin.on('error', () => { /* the program ended early; 'close' reports it */ });
    child.stdin.end(JSON.stringify(request));
  });
  return {
    status: async () => (await run('status', {}, MINUTE / 4)).access,
    // Waits for the person to answer the system window.
    accounts: async title => {
      const answer = await run('accounts', { title }, 10 * MINUTE);
      const places = (kind: CalendarPlace['kind'], list: Omit<CalendarPlace, 'kind'>[]) => list.map(place => ({ ...place, kind }));
      return { access: answer.access, accounts: places('account', answer.accounts), calendars: places('calendar', answer.calendars) };
    },
    create: async (accountId, title) => (await run('create', { accountId, title })).calendarId,
    read: async (calendarId, from) => (await run('read', { calendarId, from })).days,
    apply: async (calendarId, changes) => { await run('apply', { calendarId, ...changes }); },
  };
}

interface PretendCalendar { id: string; accountId: string; title: string; days: StoredDay[] }
interface Pretend { access: CalendarAccess; answer: CalendarAccess; accounts: Omit<CalendarPlace, 'kind'>[]; calendars: PretendCalendar[]; next: number }

/** Test runs only: a calendar kept in a file, so tests never reach the real one and can play the person using the Calendar app. */
export function pretendCalendar(file: string): CalendarBridge {
  const load = async (): Promise<Pretend> => {
    const start: Pretend = { access: 'ask', answer: 'allowed', next: 1, calendars: [], accounts: [{ id: 'cloud', name: 'iCloud', where: 'icloud' }, { id: 'mac', name: 'Default', where: 'local' }] };
    try { return { ...start, ...JSON.parse(await readFile(file, 'utf8')) }; } catch { return start; }
  };
  const save = (state: Pretend) => writeAtomic(file, JSON.stringify(state, null, 2));
  const open = async (calendarId: string) => {
    const state = await load();
    if (state.access !== 'allowed') throw new CalendarError('access');
    const calendar = state.calendars.find(item => item.id === calendarId);
    if (!calendar) throw new CalendarError('missing');
    return { state, calendar };
  };
  return {
    status: async () => (await load()).access,
    accounts: async title => {
      const state = await load();
      if (state.access === 'ask') { state.access = state.answer; await save(state); }
      if (state.access !== 'allowed') return { access: state.access, accounts: [], calendars: [] };
      return {
        access: state.access, accounts: state.accounts.map(account => ({ ...account, kind: 'account' })),
        calendars: state.calendars.filter(item => item.title === title).map(item => ({ ...state.accounts.find(account => account.id === item.accountId)!, id: item.id, kind: 'calendar' })),
      };
    },
    create: async (accountId, title) => {
      const state = await load(); const id = `calendar-${state.next++}`;
      state.calendars.push({ id, accountId, title, days: [] }); await save(state);
      return id;
    },
    read: async (calendarId, from) => (await open(calendarId)).calendar.days.filter(day => day.date >= from),
    apply: async (calendarId, { add, update, remove }) => {
      const { state, calendar } = await open(calendarId);
      for (const { alarm, ...day } of update) {
        const old = calendar.days.find(item => item.id === day.id)!;
        Object.assign(old, day, old.alarms.includes(alarm) ? {} : { alarms: [alarm] });
      }
      calendar.days = [...calendar.days.filter(day => !remove.includes(day.id)), ...add.map(({ alarm, ...day }) => ({ ...day, id: `day-${state.next++}`, alarms: [alarm], intact: true }))];
      await save(state);
    },
  };
}
