import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { formatLocalDate } from '../shared/calendar';
import { calendarChanges, desiredDays } from '../shared/calendar-sync';
import type { CalendarConnection, CalendarPlace, CalendarStatus, Person } from '../shared/types';
import { CalendarError, type CalendarBridge } from './calendar-helper';
import { writeAtomic } from './storage';

/** Belongs to this computer, so it is kept apart from people.json and never goes into a backup. */
interface Link { version: 1; calendarId: string; place: Pick<CalendarPlace, 'name' | 'where'> }

/**
 * Keeps the 「岁岁」 calendar equal to the saved days, one way only. Every check compares everything, so a check that was
 * cut short needs no record: the next one finds what is left to do.
 */
export class CalendarSync {
  private link?: Link;
  /** An earlier link on disk that must not come back to life at the next start. */
  private outdated = false;
  private current: CalendarStatus = { state: 'off', denied: false };
  private queue: Promise<unknown> = Promise.resolve();
  private waiting?: Promise<void>;
  private running = 0;
  private readonly file: string;
  constructor(private readonly bridge: CalendarBridge, directory: string, private readonly title: string, private readonly people: () => Person[]) {
    this.file = join(directory, 'calendar-link.json');
  }

  /**
   * Without this computer's own data file the link is dropped for good: the calendar may be the only copy left, so the person
   * is asked again before it follows a new, shorter list.
   */
  async initialize(hasData: boolean): Promise<void> {
    this.outdated = !hasData;
    if (hasData) try {
      const saved = JSON.parse(await readFile(this.file, 'utf8')) as Partial<Link> | null;
      if (saved?.version === 1 && typeof saved.calendarId === 'string' && typeof saved.place?.name === 'string') {
        this.link = saved as Link;
        this.current = { state: 'ok', denied: false, place: saved.place };
      }
    } catch { /* never connected, or unreadable: connecting again finds the existing calendar */ }
    void this.sync();
  }

  get status(): CalendarStatus { return this.current; }
  get busy(): boolean { return this.running > 0; }

  /** Asks for a check with whatever is saved by the time it starts. Never fails; the outcome is in `status`. */
  sync(): Promise<void> {
    return this.waiting ??= this.enqueue(async () => { this.waiting = undefined; await this.check(); });
  }
  async settled(): Promise<CalendarStatus> {
    while (this.busy) await this.queue;
    return this.current;
  }

  connect(create: boolean, placeId?: string): Promise<CalendarConnection> {
    return this.enqueue(async (): Promise<CalendarConnection> => {
      const found = await this.bridge.accounts(this.title);
      if (found.access !== 'allowed') { await this.check(); return { step: 'denied' }; }
      if (this.link) {
        await this.check();
        if (this.current.state !== 'missing' || !create) return { step: 'done' };
      }
      // An existing 「岁岁」 calendar comes first: a second one would ring twice.
      const places = found.calendars.length ? found.calendars : found.accounts;
      if (!places.length) throw new Error('没有找到能新建日历的账户。请先打开 Mac 的「日历」，添加 iCloud 或其他账户。');
      const place = placeId ? places.find(item => item.id === placeId) : places.length === 1 && places[0].kind === 'account' ? places[0] : undefined;
      if (!place) return { step: 'choose', places };
      const calendarId = place.kind === 'calendar' ? place.id : await this.bridge.create(place.id, this.title);
      const link: Link = { version: 1, calendarId, place: { name: place.name, where: place.where } };
      await writeAtomic(this.file, JSON.stringify(link, null, 2));
      this.link = link;
      this.outdated = false;
      await this.check();
      return { step: 'done' };
    }).catch(error => {
      if (error instanceof CalendarError) throw new Error(error.reason === 'refused' ? '这个账户不让岁岁新建日历，请换一个。' : '没能连上日历，请稍后再试。');
      throw error;
    });
  }

  private enqueue<T>(work: () => Promise<T>): Promise<T> {
    this.running++;
    const task = this.queue.then(work).finally(() => { this.running--; });
    this.queue = task.catch(() => undefined);
    return task;
  }

  private async check(): Promise<void> {
    const before = this.current;
    const place = this.link?.place;
    let denied = before.denied;
    // Tried again at every check, so a disk that was full for a moment does not leave the old link behind.
    if (this.outdated) await writeAtomic(this.file, '{}').then(() => { this.outdated = false; }, () => undefined);
    try {
      const access = await this.bridge.status();
      denied = access === 'denied';
      if (!this.link) { this.current = { state: 'off', denied }; return; }
      if (access !== 'allowed') { this.current = { state: 'permission', denied, place }; return; }
      const { calendarId } = this.link;
      const now = new Date();
      const today = formatLocalDate(now);
      const wanted = desiredDays(this.people(), now);
      const changes = calendarChanges(wanted, await this.bridge.read(calendarId, today));
      const changed = changes.add.length + changes.update.length + changes.remove.length;
      if (changed) {
        await this.bridge.apply(calendarId, changes);
        // Only what can be read back counts as written.
        const left = calendarChanges(wanted, await this.bridge.read(calendarId, today));
        if (left.add.length || left.update.length || left.remove.length) throw new CalendarError('write');
      }
      const throughYear = wanted.reduce((latest, day) => Math.max(latest, Number(day.date.slice(0, 4))), now.getFullYear());
      this.current = { state: 'ok', denied, place, written: { days: wanted.length, throughYear }, changed };
    } catch (error) {
      const reason = error instanceof CalendarError ? error.reason : '';
      this.current = { state: !this.link ? 'off' : reason === 'access' ? 'permission' : reason === 'missing' ? 'missing' : 'failed', denied, place };
    }
  }
}
