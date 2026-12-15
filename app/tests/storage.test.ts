import { mkdir, mkdtemp, readFile, readdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { DataStore, emptyData } from '../src/main/storage';
import { receiptTime } from '../src/shared/receipts';
import type { AppData, Person } from '../src/shared/types';

const testRoot = fileURLToPath(new URL('../../scratch/test-data/', import.meta.url));
const receipt = 'a'.repeat(64);
const sentAt = new Date('2026-10-15T01:00:00.000Z');
const person: Person = {
  id: 'sample-person', name: '示例小满', relationship: '朋友', notes: '虚构测试资料：喜欢茶', tone: 'sage',
  events: [{ id: 'sample-birthday', title: '生日', kind: 'birthday', calendar: 'solar', month: 10, day: 22,
    isLeapMonth: false, leapMonthPolicy: 'regular', leapDayPolicy: 'feb28',
    reminder: { enabled: true, channel: 'system', daysBefore: 7, time: '09:00' } }],
};
const samplePeople = (): Person[] => [structuredClone(person)];
const readJSON = async (path: string): Promise<AppData> => JSON.parse(await readFile(path, 'utf8')) as AppData;

async function createStore(label: string): Promise<DataStore> {
  // Retained under ignored scratch/ for inspection; cleanup requires user authorization.
  await mkdir(testRoot, { recursive: true });
  const directory = await mkdtemp(join(testRoot, `${label}-`));
  const store = new DataStore(directory);
  await store.initialize();
  return store;
}

describe('local data durability', () => {
  it('starts empty and keeps caller snapshots independent of the stored data', async () => {
    const store = await createStore('snapshot');
    expect(store.snapshot()).toEqual(emptyData());
    const input = samplePeople();
    await store.savePeople(input);
    input[0].notes = 'caller changed its input';
    const snapshot = store.snapshot();
    snapshot.people[0].events[0].reminder.enabled = false;
    snapshot.notificationHistory[receipt] = sentAt.toISOString();
    expect(store.snapshot().people).toEqual(samplePeople());
    expect(store.snapshot().notificationHistory).toEqual({});
  });

  it('retains people, private notes, calendar export metadata and receipts after restart', async () => {
    const store = await createStore('restart');
    await store.savePeople(samplePeople());
    await store.markNotified(receipt, sentAt);
    await store.markExported(person.id, person.events[0].id, 2035);
    const restarted = new DataStore(store.directory);
    await restarted.initialize();
    expect(restarted.snapshot()).toEqual(store.snapshot());
    expect(restarted.snapshot().people[0].events[0].calendarExport).toMatchObject({ throughYear: 2035 });
    expect(restarted.snapshot().notificationHistory).toEqual({ [receipt]: receiptTime(sentAt) });
  });

  it('serializes concurrent people saves and receipts without losing either', async () => {
    const store = await createStore('concurrent');
    const pending: Promise<AppData>[] = [];
    const expectedHistory: Record<string, string> = {};
    for (let i = 1; i <= 12; i++) {
      const people = samplePeople();
      people[0].notes = `虚构修改 ${i}`;
      const key = i.toString(16).padStart(64, '0');
      const at = new Date(sentAt.getTime() + i * 1000);
      pending.push(store.savePeople(people), store.markNotified(key, at));
      expectedHistory[key] = receiptTime(at);
    }
    await Promise.all(pending);
    expect(store.snapshot().people[0].notes).toBe('虚构修改 12');
    expect(store.snapshot().notificationHistory).toEqual(expectedHistory);
    expect(await readJSON(store.filePath)).toEqual(store.snapshot());
    expect((await readdir(store.directory)).filter(name => name.endsWith('.pending'))).toEqual([]);
  });

  it('rejects an invalid backup without touching the existing memory or file', async () => {
    const store = await createStore('invalid-import');
    await store.savePeople(samplePeople());
    await store.markNotified(receipt, sentAt);
    const original = await readFile(store.filePath, 'utf8');
    await expect(store.importData({ schemaVersion: 2, people: [] })).rejects.toThrow();
    await expect(store.importData({ schemaVersion: 1, people: [{ ...person, name: '' }] })).rejects.toThrow();
    expect(await readFile(store.filePath, 'utf8')).toBe(original);
    expect(store.snapshot()).toEqual(JSON.parse(original));
    expect((await readdir(store.directory)).filter(name => name.startsWith('before-import-'))).toEqual([]);
  });

  it('fails safely on damaged saved data and leaves the original bytes intact', async () => {
    const store = await createStore('damaged-file');
    const damaged = '{"schemaVersion":1,"people":[';
    await writeFile(store.filePath, damaged, 'utf8');
    const restarted = new DataStore(store.directory);
    await expect(restarted.initialize()).rejects.toThrow();
    expect(await readFile(store.filePath, 'utf8')).toBe(damaged);
  });

  it('preserves the latest queued data before atomically replacing it with an import', async () => {
    const store = await createStore('import-backup');
    await store.savePeople(samplePeople());
    const updated = samplePeople();
    updated[0].notes = '导入前最后一次保存的虚构备注';
    const incoming = samplePeople();
    incoming[0].name = '示例林林';
    const save = store.savePeople(updated);
    const mark = store.markNotified(receipt, sentAt);
    const imported = store.importData({ schemaVersion: 1, people: incoming, notificationHistory: { ['b'.repeat(64)]: sentAt.toISOString() } });
    await Promise.all([save, mark, imported]);
    const backups = (await readdir(store.directory)).filter(name => name.startsWith('before-import-'));
    expect(backups).toHaveLength(1);
    expect(await readJSON(join(store.directory, backups[0]))).toEqual({ schemaVersion: 1, people: updated, notificationHistory: { [receipt]: receiptTime(sentAt) } });
    expect(store.snapshot()).toEqual({ schemaVersion: 1, people: incoming, notificationHistory: { [receipt]: receiptTime(sentAt) } });
    const restarted = new DataStore(store.directory);
    await restarted.initialize();
    expect(restarted.snapshot()).toEqual(store.snapshot());
  });

  it('queues an explicit preservation after prior pending writes', async () => {
    const store = await createStore('queued-backup');
    const save = store.savePeople(samplePeople());
    const mark = store.markNotified(receipt, sentAt);
    const preserved = await store.preserveBackup();
    await Promise.all([save, mark]);
    expect(await readJSON(preserved)).toEqual(store.snapshot());
  });

  it('rejects a valid but oversized save without corrupting the old file or write queue', async () => {
    const store = await createStore('size-boundary');
    await store.savePeople(samplePeople());
    const original = await readFile(store.filePath, 'utf8');
    // 750 valid notes of 10,000 CJK characters exceed the on-disk 20 MB limit.
    const oversized: Person[] = Array.from({ length: 750 }, (_, index) => ({ ...person, id: `large-person-${index}`, notes: '茶'.repeat(10000), events: [] }));
    await expect(store.savePeople(oversized)).rejects.toThrow('20 MB');
    expect(await readFile(store.filePath, 'utf8')).toBe(original);
    expect(store.snapshot().people).toEqual(samplePeople());
    const next = samplePeople();
    next[0].notes = '缩短后可正常保存';
    await store.savePeople(next);
    const restarted = new DataStore(store.directory);
    await restarted.initialize();
    expect(restarted.snapshot().people).toEqual(next);
  });

  it('keeps only structurally valid local notification receipts when reopening', async () => {
    const store = await createStore('receipt-validation');
    await writeFile(store.filePath, JSON.stringify({ schemaVersion: 1, people: samplePeople(), notificationHistory: {
      [receipt]: sentAt.toISOString(), ['b'.repeat(64)]: 'invalid-date', unexpected: sentAt.toISOString(), ['c'.repeat(64)]: 42,
    } }), 'utf8');
    await store.initialize();
    expect(store.snapshot().notificationHistory).toEqual({ [receipt]: sentAt.toISOString() });
  });
});
