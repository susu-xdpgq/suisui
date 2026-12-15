import { EventEmitter } from 'node:events';
import { mkdtemp, readdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterEach, expect, it, vi } from 'vitest';
import type { AppData } from '../src/shared/types';

async function start(options: { damaged?: boolean; decline?: boolean; permissionDenied?: boolean; deniedOnce?: boolean; secondReminderAt?: string; accepted?: boolean; now?: Date; reminder?: { daysBefore: number; time: string } } = {}) {
  const directory = await mkdtemp(resolve('../scratch/lifecycle-'));
  const file = join(directory, 'people.json');
  const backup = join(directory, 'backup.json');
  const data: AppData = {schemaVersion: 1, notificationHistory: {}, people: [{
    id:'sample', name:'虚构亲友', relationship:'', tone:'sage', notes:'不吃香菜\n第二行不给旁人看', events:[{
      id:'day', title:'生日', kind:'birthday', calendar:'solar', month:12, day:7,
      isLeapMonth:false, leapDayPolicy:'feb28', leapMonthPolicy:'regular',
      reminder:{enabled:true,channel:'system',...(options.reminder ?? {daysBefore:7,time:'09:00'})}
    }, ...(options.secondReminderAt ? [{
      id:'day2', title:'纪念日', kind:'anniversary' as const, calendar:'solar' as const, month:12, day:7,
      isLeapMonth:false, leapDayPolicy:'feb28' as const, leapMonthPolicy:'regular' as const,
      reminder:{enabled:true,channel:'system' as const,daysBefore:7,time:options.secondReminderAt}
    }] : [])]
  }]};
  await writeFile(backup, JSON.stringify(data));
  await writeFile(file, options.damaged ? 'damaged original' : JSON.stringify(data));
  vi.useFakeTimers({toFake:['Date']});
  vi.setSystemTime(options.now ?? new Date(2026,10,30,8,59,55));
  let check: (()=>void) | undefined;
  vi.stubGlobal('setInterval', (fn:()=>void) => { check = fn; return 1; });
  vi.stubGlobal('__dirname', directory);
  const app = Object.assign(new EventEmitter(), {
    setName:vi.fn(), setAppUserModelId:vi.fn(), requestSingleInstanceLock:()=>true,
    getPath:()=>directory, getVersion:()=>'test', whenReady:()=>Promise.resolve(), quit:vi.fn()
  });
  let attempts = 0;
  const sent: {title: string; body: string}[] = [];
  class MockNotification extends EventEmitter {
    static isSupported() { return true; }
    constructor(options: {title: string; body: string}) { super(); sent.push(options); }
    show() {
      attempts++;
      if (options.accepted) { this.emit('show'); return; }
      if (options.deniedOnce) { if (attempts === 1) this.emit('failed', {}, 'not allowed'); else this.emit('show'); return; }
      if (attempts === 1 || options.permissionDenied) this.emit('failed', {}, options.permissionDenied ? 'not allowed' : 'temporary failure');
      else this.emit('show');
    }
  }
  const noop=()=>{};
  const handlers = new Map<string, (event: unknown, ...args: unknown[]) => Promise<unknown>>();
  let window: Window | undefined;
  class Window extends EventEmitter {
    webContents=Object.assign(new EventEmitter(),{setWindowOpenHandler:noop, mainFrame:{url:''}});
    constructor() { super(); window = this; }
    loadFile=(path:string)=>{ this.webContents.mainFrame.url = pathToFileURL(path).href; };
  }
  class Tray extends EventEmitter {setToolTip=noop;setContextMenu=noop;}
  vi.resetModules();
  vi.doMock('electron',()=>({
    app, BrowserWindow:Window, Tray, Notification:MockNotification, ipcMain:{handle:(channel:string, handler:(event: unknown, ...args: unknown[]) => Promise<unknown>)=>handlers.set(channel, handler)},
    Menu:{buildFromTemplate:noop,setApplicationMenu:noop},
    nativeImage:{createFromPath:()=>({})},
    dialog:{showMessageBox:async()=>({response:options.decline?0:1}),showOpenDialog:async()=>({filePaths:[backup]}),showErrorBox:noop}
  }));
  await import('../src/main/main');
  await vi.waitFor(()=>expect(check || app.quit.mock.calls.length).toBeTruthy());
  const call = (channel: string, ...args: unknown[]) => handlers.get(channel)!({sender: window!.webContents, senderFrame: window!.webContents.mainFrame}, ...args);
  const info = async () => await call('app:info') as {reminderError?: string};
  const at = (time: Date) => { vi.setSystemTime(time); check?.(); };
  return {file,directory,info,call,at,data,sent,count:()=>attempts, tick:(seconds:number)=>at(new Date(2026,10,30,9,0,seconds))};
}
afterEach(()=>{vi.useRealTimers();vi.unstubAllGlobals();vi.doUnmock('electron');});

it('records delivery only after acceptance and retries a temporary rejection once',async()=>{
  const run=await start();
  run.tick(2);
  expect(run.count()).toBe(1);
  expect(run.sent[0]).toEqual({title:'虚构亲友 · 生日', body:'还有 7 天，12月7日周一\nTA 的喜好：不吃香菜'});
  expect(JSON.parse(await readFile(run.file,'utf8')).notificationHistory).toEqual({});
  run.tick(17);
  expect(run.count()).toBe(2);
  await vi.waitFor(async()=>expect(Object.keys(JSON.parse(await readFile(run.file,'utf8')).notificationHistory)).toHaveLength(1));
  run.tick(32);
  expect(run.count()).toBe(2);
});
it('does not repeatedly prompt on a permission rejection',async()=>{
  const run=await start({permissionDenied:true});
  run.tick(2);run.tick(17);run.tick(32);
  expect(run.count()).toBe(1);
  expect(JSON.parse(await readFile(run.file,'utf8')).notificationHistory).toEqual({});
});
it('clears the notification error once a later reminder is delivered on its first try',async()=>{
  const run=await start({deniedOnce:true, secondReminderAt:'09:01'});
  run.tick(2);
  expect(run.count()).toBe(1);
  expect((await run.info()).reminderError).toBeTruthy();
  run.tick(65);
  expect(run.count()).toBe(2);
  await vi.waitFor(async()=>expect((await run.info()).reminderError).toBeUndefined());
});
it('still reminds at midnight when that was asked for moments after the early reminder',async()=>{
  const run=await start({accepted:true, now:new Date(2026,11,6,23,58,55), reminder:{daysBefore:1,time:'23:59'}});
  const history=async()=>Object.values(JSON.parse(await readFile(run.file,'utf8')).notificationHistory).map(sentAt=>String(sentAt).slice(0,19));
  run.at(new Date(2026,11,6,23,59,5));
  await vi.waitFor(async()=>expect(await history()).toEqual(['2026-12-06T23:59:05']));
  const people=structuredClone(run.data.people);
  Object.assign(people[0].events[0],{reminder:{...people[0].events[0].reminder,time:'00:00'},sameDayOverrideDate:'2026-12-07'});
  await run.call('data:save-people',people);
  run.at(new Date(2026,11,6,23,59,50));
  expect(run.count()).toBe(1);
  run.at(new Date(2026,11,7,0,0,5));
  expect(run.count()).toBe(2);
  expect(run.sent[1].body).toContain('今天');
  await vi.waitFor(async()=>expect(await history()).toEqual(['2026-12-07T00:00:05']));
  run.at(new Date(2026,11,7,0,0,20));
  expect(run.count()).toBe(2);
});
it('recovers a damaged startup file and preserves the original bytes',async()=>{
  const run=await start({damaged:true});
  expect(JSON.parse(await readFile(run.file,'utf8')).people[0].name).toBe('虚构亲友');
  const copy=(await readdir(run.directory)).find(name=>name.startsWith('before-recovery-'));
  expect(await readFile(join(run.directory,copy!),'utf8')).toBe('damaged original');
});
it('leaves the damaged original untouched when recovery is declined',async()=>{
  const run=await start({damaged:true,decline:true});
  expect(await readFile(run.file,'utf8')).toBe('damaged original');
});
