import { EventEmitter } from 'node:events';
import { mkdtemp, readdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { afterEach, expect, it, vi } from 'vitest';
import type { AppData } from '../src/shared/types';

async function start(options: { damaged?: boolean; decline?: boolean; permissionDenied?: boolean } = {}) {
  const directory = await mkdtemp(resolve('../scratch/lifecycle-'));
  const file = join(directory, 'people.json');
  const backup = join(directory, 'backup.json');
  const data: AppData = {schemaVersion: 1, notificationHistory: {}, people: [{
    id:'sample', name:'虚构亲友', relationship:'', tone:'sage', notes:'', events:[{
      id:'day', title:'生日', kind:'birthday', calendar:'solar', month:12, day:7,
      isLeapMonth:false, leapDayPolicy:'feb28', leapMonthPolicy:'regular',
      reminder:{enabled:true,channel:'system',daysBefore:7,time:'09:00'}
    }]
  }]};
  await writeFile(backup, JSON.stringify(data));
  await writeFile(file, options.damaged ? 'damaged original' : JSON.stringify(data));
  vi.useFakeTimers({toFake:['Date']});
  vi.setSystemTime(new Date(2026,10,30,8,59,55));
  let check: (()=>void) | undefined;
  vi.stubGlobal('setInterval', (fn:()=>void) => { check = fn; return 1; });
  vi.stubGlobal('__dirname', directory);
  const app = Object.assign(new EventEmitter(), {
    setName:vi.fn(), setAppUserModelId:vi.fn(), requestSingleInstanceLock:()=>true,
    getPath:()=>directory, whenReady:()=>Promise.resolve(), quit:vi.fn()
  });
  let attempts = 0;
  class MockNotification extends EventEmitter {
    static isSupported() { return true; }
    show() {
      attempts++;
      if (attempts === 1 || options.permissionDenied) this.emit('failed', {}, options.permissionDenied ? 'not allowed' : 'temporary failure');
      else this.emit('show');
    }
  }
  const noop=()=>{};
  class Window extends EventEmitter {
    webContents=Object.assign(new EventEmitter(),{setWindowOpenHandler:noop});
    loadFile=noop;
  }
  class Tray extends EventEmitter {setToolTip=noop;setContextMenu=noop;}
  vi.resetModules();
  vi.doMock('electron',()=>({
    app, BrowserWindow:Window, Tray, Notification:MockNotification, ipcMain:{handle:noop},
    Menu:{buildFromTemplate:noop,setApplicationMenu:noop},
    nativeImage:{createFromBitmap:()=>({setTemplateImage:noop})},
    dialog:{showMessageBox:async()=>({response:options.decline?0:1}),showOpenDialog:async()=>({filePaths:[backup]}),showErrorBox:noop}
  }));
  await import('../src/main/main');
  await vi.waitFor(()=>expect(check || app.quit.mock.calls.length).toBeTruthy());
  return {file,directory,count:()=>attempts, tick:(seconds:number)=>{
    vi.setSystemTime(new Date(2026,10,30,9,0,seconds)); check?.();
  }};
}
afterEach(()=>{vi.useRealTimers();vi.unstubAllGlobals();vi.doUnmock('electron');});

it('records delivery only after acceptance and retries a temporary rejection once',async()=>{
  const run=await start();
  run.tick(2);
  expect(run.count()).toBe(1);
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
