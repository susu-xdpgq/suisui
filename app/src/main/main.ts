import { app, BrowserWindow, dialog, ipcMain, Menu, nativeImage, Notification, shell, Tray } from 'electron';
import { copyFile, readFile, stat } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { extname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { nativeCalendar, pretendCalendar } from './calendar-helper';
import { CalendarSync } from './calendar-sync';
import { DataStore, MAX_DATA_BYTES, writeAtomic } from './storage';
import { dueNotifications, reminderStatus, RETRY_WINDOW_MS, type DueNotification } from './scheduler';
import { buildCalendar } from '../shared/ics';
import { formatLocalDate } from '../shared/calendar';
import { noticeText } from '../shared/notice';
import { parseBackup } from '../shared/validation';

const testMode=Boolean(process.env.IMPORTANT_DAYS_DATA_DIR);
if(testMode) app.setPath('userData',resolve(process.env.IMPORTANT_DAYS_DATA_DIR!));
app.setName('岁岁');
app.setAppUserModelId('com.importantdays.desktop');
let mainWindow:BrowserWindow|null=null;
let tray:Tray|null=null;
let quitting=false;
let store:DataStore;
/** macOS only: elsewhere days reach a calendar as an exported file. */
let calendar:CalendarSync|undefined;
let timer:NodeJS.Timeout|undefined;

let lastCheck=new Date();
let reminderError: string|undefined;
const CHECK_ERROR='提醒检查未完成，请重新打开应用检查。';
const uiPath=join(__dirname,'../renderer/index.html');
const uiURL=pathToFileURL(uiPath).href;
const iconPath=app.isPackaged?join(process.resourcesPath,'icon.png'):join(__dirname,'../../resources/icon.png');
const singleInstance=app.requestSingleInstanceLock();
if(!singleInstance) app.quit();
function showWindow(){ if(mainWindow){mainWindow.show();mainWindow.focus();}else createWindow(); }
function createWindow(){
  mainWindow=new BrowserWindow({width:1220,height:840,minWidth:940,minHeight:680,backgroundColor:'#F7F6F2',show:false,title:'岁岁',icon:iconPath,titleBarStyle:process.platform==='darwin'?'hiddenInset':'default',webPreferences:{preload:join(__dirname,'preload.cjs'),nodeIntegration:false,contextIsolation:true,sandbox:true,webSecurity:true}});
  mainWindow.once('ready-to-show',()=>mainWindow?.show());
  mainWindow.on('close',event=>{if(!quitting && tray){event.preventDefault();mainWindow?.hide();}});
  mainWindow.on('closed',()=>{mainWindow=null;});
  mainWindow.webContents.setWindowOpenHandler(()=>({action:'deny'}));
  mainWindow.webContents.on('will-navigate',(event,url)=>{if(url!==uiURL)event.preventDefault();});
  mainWindow.webContents.on('will-attach-webview',event=>event.preventDefault());
  void mainWindow.loadFile(uiPath);
}
function createTray(){
  // trayTemplate.png is a macOS template image (black + alpha, @2x picked up automatically); Windows uses a small colour ICO.
  const trayFile=process.platform==='darwin'?'trayTemplate.png':'tray.ico';
  const icon=nativeImage.createFromPath(app.isPackaged?join(process.resourcesPath,trayFile):join(__dirname,'../../resources',trayFile));
  tray=new Tray(icon);tray.setToolTip('岁岁 · 后台提醒已运行');
  tray.setContextMenu(Menu.buildFromTemplate([{label:'打开岁岁',click:showWindow},{type:'separator'},{label:'退出（停止系统通知）',click:()=>{quitting=true;app.quit();}}]));
  tray.on('click',showWindow);
}
function handle(channel:string,handler:(...args:any[])=>unknown){
  ipcMain.handle(channel,async(event,...args)=>{
    if(!mainWindow || event.sender!==mainWindow.webContents || event.senderFrame!==mainWindow.webContents.mainFrame || event.senderFrame.url!==uiURL) throw new Error('不允许的请求来源。');
    try{return await handler(...args);}catch(error){
      // Only controlled user-facing error text crosses the bridge; no personal data is logged.
      const message=error instanceof Error?error.message:'操作未完成，请重试。';
      throw new Error(message);
    }
  });
}
async function saveDialog(name:string,extension:string,title:string):Promise<string|undefined>{
  const result=await dialog.showSaveDialog(mainWindow!,{title,defaultPath:name,filters:[{name:extension.toUpperCase(),extensions:[extension]}]});
  return result.canceled?undefined:result.filePath;
}
async function readBackup(file: string) {
  if ((await stat(file)).size > MAX_DATA_BYTES) throw new Error('备份超过 20 MB。');
  const bytes = await readFile(file);
  if (bytes.length > MAX_DATA_BYTES) throw new Error('备份超过 20 MB。');
  try { return parseBackup(JSON.parse(bytes.toString('utf8'))); }
  catch { throw new Error('备份格式无效，原资料已保留。'); }
}

async function recoverOnStartup(): Promise<boolean> {
  for (;;) {
    const choice = await dialog.showMessageBox({
      type: 'warning', message: '无法读取本机资料', detail: '选择以前导出的备份恢复。当前资料文件将另存一份。',
      buttons: ['退出', '选择备份恢复'], defaultId: 1, cancelId: 0,
    });
    if (choice.response !== 1) return false;
    const selected = await dialog.showOpenDialog({ properties: ['openFile'], filters: [{ name: '资料备份', extensions: ['json'] }] });
    if (selected.canceled || !selected.filePaths.length) continue;
    try {
      const backup = await readBackup(selected.filePaths[0]);
      const confirm = await dialog.showMessageBox({message: `恢复这份备份中的 ${backup.people.length} 位亲友？`, detail: '「岁岁」日历里今天及以后的日程也会换成备份里的日子。', buttons: ['取消','恢复'],defaultId:0,cancelId:0});
      if (confirm.response !== 1) continue;
      await copyFile(store.filePath, join(store.directory, `before-recovery-${randomUUID()}.json`));
      await store.savePeople(backup.people);
      return true;
    } catch (error) {
      dialog.showErrorBox('恢复未完成', error instanceof Error ? error.message : '请检查备份和目录权限。');
    }
  }
}

function registerIPC(){
  let lastCalendar: string | undefined;
  handle('calendar:open-last', async () => {
    if (!lastCalendar || extname(lastCalendar).toLowerCase() !== '.ics') throw new Error('请先导出日历文件。');
    const error = await shell.openPath(lastCalendar);
    if (error) throw new Error('系统无法打开日历文件。请在日历应用中选择导入。');
  });
  handle('data:get',()=>store.snapshot());
  handle('data:save-people',async input=>{const saved=await store.savePeople(input);void calendar?.sync();return saved;});
  handle('calendar:settled',()=>calendar?.settled());
  handle('calendar:connect',(create:unknown,placeId:unknown)=>{
    if(!calendar)throw new Error('这台电脑不支持直接添加到日历。');
    return calendar.connect(create===true,typeof placeId==='string'?placeId:undefined);
  });
  handle('calendar:open-settings',()=>shell.openExternal('x-apple.systempreferences:com.apple.preference.security?Privacy_Calendars'));
  handle('app:info',()=>({version:app.getVersion(),platform:process.platform,dataPath:store.directory,notificationSupported:Notification.isSupported(),testMode,reminderError,calendar:calendar?.status,...reminderStatus(store.snapshot(),new Date())}));
  handle('calendar:export',async(personId:unknown,eventId:unknown)=>{
    if(typeof personId!=='string'||typeof eventId!=='string')throw new Error('请选择要导出的日子。');
    const person=store.snapshot().people.find(p=>p.id===personId);
    const event=person?.events.find(e=>e.id===eventId);
    if(!person||!event)throw new Error('这条记录已变化，请刷新后重试。');
    if(event.reminder.channel!=='calendar')throw new Error('请先将提醒方式设为“添加到日历”并保存。');
    const result=buildCalendar(person,event,new Date(),10);
    if(!result.eventCount)throw new Error('所选日期超出支持的导出范围。');
    const safeName=`${person.name}-${event.title}`.replace(/[\\/:*?"<>|\x00-\x1f]/g,'-').slice(0,100);
    const destination=await saveDialog(`${safeName}.ics`,'ics','导出日历文件');
    if(!destination)return{status:'cancelled'};
    if (extname(destination).toLowerCase() !== '.ics') throw new Error('文件名需要以 .ics 结尾。');
    await writeAtomic(destination, result.content);
    lastCalendar = destination;
    await store.markExported(personId,eventId,result.throughYear);
    return{status:'saved',path:destination,throughYear:result.throughYear,eventCount:result.eventCount};
  });
  handle('backup:export',async()=>{
    const destination=await saveDialog(`岁岁-备份-${formatLocalDate(new Date())}.json`,'json','导出资料备份');
    if(!destination)return{status:'cancelled'};
    const data=store.snapshot();
    await writeAtomic(destination,JSON.stringify({...data,notificationHistory:{}},null,2));
    return{status:'saved',path:destination};
  });
  handle('backup:import',async()=>{
    const selection=await dialog.showOpenDialog(mainWindow!,{title:'选择资料备份',filters:[{name:'JSON 备份',extensions:['json']}],properties:['openFile']});
    if(selection.canceled||!selection.filePaths[0])return{status:'cancelled'};
    const selected=selection.filePaths[0];
    const validated = await readBackup(selected);
    const confirmation=await dialog.showMessageBox(mainWindow!,{type:'question',title:'恢复资料备份',message:`将恢复 ${validated.people.length} 位亲友的资料`,detail:`这会替换应用内当前资料${calendar&&calendar.status.state!=='off'?'，「岁岁」日历里今天及以后的日程也会换成备份里的日子':''}。恢复前会自动保留一份本机备份；以前用文件导入日历的日程不受影响。`,buttons:['取消','备份当前资料并恢复'],defaultId:0,cancelId:0,noLink:true});
    if(confirmation.response!==1)return{status:'cancelled'};
    const data=await store.importData(validated);
    void calendar?.sync();
    return{status:'imported',data};
  });
  handle('notification:test',()=>{
    const supported=Notification.isSupported();
    if(supported&&!testMode){
      const n=new Notification({title:'岁岁',body:'这是一条测试通知。你可以在这里收到生日和纪念日提醒。',silent:false});
      n.on('click',showWindow);
      n.on('failed',()=>{reminderError='测试通知未能发出，请检查系统通知设置。';});
      n.on('show',()=>{reminderError=undefined;});
      n.show();
    }
    return{supported};
  });
}
const pending = new Map<string, Notification>();
const attempted = new Map<string, {count: number; retryAt: number; trigger: number}>();
let sessionStart = new Date();

function dispatch(item: DueNotification, now: Date) {
  const { key, event, person, occurrence } = item;
  const trigger = item.trigger.getTime();
  const prior = attempted.get(key);
  if (pending.has(key) || (prior && (prior.retryAt > now.getTime() || prior.count >= 2))) return;
  const attempt = { count: (prior?.count ?? 0) + 1, retryAt: Infinity, trigger };
  attempted.set(key, attempt);
  const accepted = async () => {
    // Any delivered reminder proves notifications work again, whichever reminder failed earlier.
    reminderError = undefined;
    // Once the receipt is saved it alone decides; the attempt must not block a reminder the person then asks for.
    try { await store.markNotified(key, new Date()); attempted.delete(key); }
    catch { reminderError = '系统已接收通知，但发送记录未能保存。'; }
    finally { pending.delete(key); }
  };
  if (testMode) { void accepted(); return; }
  const failed = (error: string) => {
    pending.delete(key);
    reminderError = '最近一次系统通知发送失败，请在设置中检查通知权限。';
    if (!/denied|not allowed|UNErrorDomain.*1\b/i.test(error)) attempt.retryAt = Date.now() + 15_000;
  };
  try {
    const notification = new Notification(noticeText(person, event, occurrence));
    pending.set(key, notification);
    notification.once('click', showWindow);
    notification.once('failed', (_event, error) => failed(error));
    notification.once('show', () => { void accepted(); });
    notification.show();
  } catch { failed(''); }
}

function checkReminders() {
  const now = new Date();
  const previous = lastCheck;
  lastCheck = now;
  // A new day moves the ten-year range on.
  if (formatLocalDate(now) !== formatLocalDate(previous)) void calendar?.sync();
  try {
    for (const [key, attempt] of attempted) {
      if (now.getTime() - attempt.trigger > RETRY_WINDOW_MS) { attempted.delete(key); pending.delete(key); }
    }
    const start = attempted.size ? sessionStart : previous;
    const due = dueNotifications(store.snapshot(), now, start);
    if (reminderError === CHECK_ERROR) reminderError = undefined;
    if (!due.length || !Notification.isSupported()) return;
    for (const item of due) {
      if (item.trigger > previous || attempted.has(item.key)) dispatch(item, now);
    }
  } catch { reminderError = CHECK_ERROR; }
}
if(singleInstance){
  app.on('second-instance',showWindow);
  app.whenReady().then(async()=>{
    // Packaged builds take the multi-size icon from the bundle; only a dev run needs the PNG.
    if(process.platform==='darwin'&&!app.isPackaged)app.dock?.setIcon(iconPath);
    store=new DataStore(app.getPath('userData'));
    try{await store.initialize();}catch{
      if (!await recoverOnStartup()) { app.quit(); return; }
    }
    Menu.setApplicationMenu(Menu.buildFromTemplate([
      ...(process.platform==='darwin'?[{label:'岁岁',submenu:[{role:'about' as const},{type:'separator' as const},{role:'hide' as const},{role:'hideOthers' as const},{type:'separator' as const},{label:'退出岁岁',accelerator:'Cmd+Q',click:()=>{quitting=true;app.quit();}}]}]:[]),
      {label:'编辑',submenu:[{role:'undo'},{role:'redo'},{type:'separator'},{role:'cut'},{role:'copy'},{role:'paste'},{role:'selectAll'}]},
      {label:'窗口',submenu:[{role:'minimize'},{label:'显示主窗口',click:showWindow}]},
    ]));
    if(process.platform==='darwin'){
      // Test runs use a pretend calendar; with IMPORTANT_DAYS_REAL_CALENDAR they write to one of their own, never to 「岁岁」.
      const pretend=testMode&&!process.env.IMPORTANT_DAYS_REAL_CALENDAR;
      const program=app.isPackaged?join(process.resourcesPath,'calendar-helper'):join(__dirname,'../native/calendar-helper');
      calendar=new CalendarSync(pretend?pretendCalendar(join(store.directory,'fake-calendar.json')):nativeCalendar(program),store.directory,testMode?'岁岁测试':'岁岁',()=>store.snapshot().people);
      await calendar.initialize(store.existed);
      // Back from System Settings or the Calendar app: look again at whatever was wrong.
      app.on('browser-window-focus',()=>{if(calendar!.status.state!=='ok'&&!calendar!.busy)void calendar!.sync();});
    }
    registerIPC();createTray();createWindow();sessionStart=lastCheck=new Date();timer=setInterval(()=>void checkReminders(),15000);
    app.on('activate',showWindow);
  });
}
let waitedForCalendar=false;
app.on('before-quit',event=>{
  quitting=true;if(timer)clearInterval(timer);
  // What was just saved should reach the calendar before 岁岁 is gone; anything left over is done at the next start.
  if(!calendar?.busy||waitedForCalendar)return;
  event.preventDefault();waitedForCalendar=true;
  void Promise.race([calendar.settled(),new Promise(done=>setTimeout(done,10_000))]).then(()=>app.quit());
});
app.on('window-all-closed',()=>{if(!tray)app.quit();});
