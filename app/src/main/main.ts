import { app, BrowserWindow, dialog, ipcMain, Menu, nativeImage, Notification, Tray } from 'electron';
import { readFile, writeFile, stat } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { DataStore } from './storage';
import { dueNotifications } from './scheduler';
import { buildCalendar } from '../shared/ics';
import { formatLocalDate } from '../shared/calendar';
import { parseBackup } from '../shared/validation';

const testMode=Boolean(process.env.IMPORTANT_DAYS_DATA_DIR);
if(testMode) app.setPath('userData',resolve(process.env.IMPORTANT_DAYS_DATA_DIR!));
app.setName('重要日子');
app.setAppUserModelId('com.importantdays.desktop');
let mainWindow:BrowserWindow|null=null;
let tray:Tray|null=null;
let quitting=false;
let store:DataStore;
let timer:NodeJS.Timeout|undefined;
let checking=false;
let lastCheck=new Date();
let reminderError: string|undefined;
const uiPath=join(__dirname,'../renderer/index.html');
const uiURL=pathToFileURL(uiPath).href;
const iconPath=app.isPackaged?join(process.resourcesPath,'icon.png'):join(__dirname,'../../resources/icon.png');
const singleInstance=app.requestSingleInstanceLock();
if(!singleInstance) app.quit();
function showWindow(){ if(mainWindow){mainWindow.show();mainWindow.focus();}else createWindow(); }
function createWindow(){
  mainWindow=new BrowserWindow({width:1220,height:840,minWidth:940,minHeight:680,backgroundColor:'#f7f8f3',show:false,title:'重要日子',icon:iconPath,titleBarStyle:process.platform==='darwin'?'hiddenInset':'default',webPreferences:{preload:join(__dirname,'preload.cjs'),nodeIntegration:false,contextIsolation:true,sandbox:true,webSecurity:true}});
  mainWindow.once('ready-to-show',()=>mainWindow?.show());
  mainWindow.on('close',event=>{if(!quitting && tray){event.preventDefault();mainWindow?.hide();}});
  mainWindow.on('closed',()=>{mainWindow=null;});
  mainWindow.webContents.setWindowOpenHandler(()=>({action:'deny'}));
  mainWindow.webContents.on('will-navigate',(event,url)=>{if(url!==uiURL)event.preventDefault();});
  mainWindow.webContents.on('will-attach-webview',event=>event.preventDefault());
  void mainWindow.loadFile(uiPath);
}
function createTray(){
  const size=22;const pixels=Buffer.alloc(size*size*4);
  const mark=(x:number,y:number)=>{const i=(y*size+x)*4;pixels[i]=process.platform==='darwin'?0:50;pixels[i+1]=process.platform==='darwin'?0:107;pixels[i+2]=process.platform==='darwin'?0:84;pixels[i+3]=255;};
  for(let y=4;y<20;y++)for(let x=3;x<20;x++)if(x<5||x>17||y<6||y>17||y===9||y===10)mark(x,y);
  for(let y=2;y<8;y++)for(const x of [7,8,14,15])mark(x,y);
  for(let y=13;y<16;y++)for(let x=8;x<12;x++)mark(x,y);
  const icon=nativeImage.createFromBitmap(pixels,{width:size,height:size});icon.setTemplateImage(process.platform==='darwin');
  tray=new Tray(icon);tray.setToolTip('重要日子 · 后台提醒已运行');
  tray.setContextMenu(Menu.buildFromTemplate([{label:'打开重要日子',click:showWindow},{type:'separator'},{label:'退出（停止系统通知）',click:()=>{quitting=true;app.quit();}}]));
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
function registerIPC(){
  handle('data:get',()=>store.snapshot());
  handle('data:save-people',async input=>store.savePeople(input));
  handle('app:info',()=>({version:app.getVersion(),platform:process.platform,dataPath:store.directory,notificationSupported:Notification.isSupported(),testMode,reminderError}));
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
    await writeFile(destination,result.content,'utf8');
    await store.markExported(personId,eventId,result.throughYear);
    return{status:'saved',path:destination,throughYear:result.throughYear,eventCount:result.eventCount};
  });
  handle('backup:export',async()=>{
    const destination=await saveDialog(`重要日子-备份-${formatLocalDate(new Date())}.json`,'json','导出资料备份');
    if(!destination)return{status:'cancelled'};
    const data=store.snapshot();
    await writeFile(destination,JSON.stringify({...data,notificationHistory:{}},null,2),'utf8');
    return{status:'saved',path:destination};
  });
  handle('backup:import',async()=>{
    const selection=await dialog.showOpenDialog(mainWindow!,{title:'选择重要日子备份',filters:[{name:'JSON 备份',extensions:['json']}],properties:['openFile']});
    if(selection.canceled||!selection.filePaths[0])return{status:'cancelled'};
    const selected=selection.filePaths[0];
    if((await stat(selected)).size>20*1024*1024)throw new Error('备份过大，暂不支持超过 20 MB 的文件。');
    let parsed:unknown;
    try{parsed=JSON.parse(await readFile(selected,'utf8'));}catch{throw new Error('这不是可读取的 JSON 备份，现有资料未修改。');}
    const validated=parseBackup(parsed);
    const confirmation=await dialog.showMessageBox(mainWindow!,{type:'question',title:'恢复资料备份',message:`将恢复 ${validated.people.length} 位亲友的资料`,detail:'这会替换应用内当前资料。恢复前会自动保留一份本机备份；已导入外部日历的日程不受影响。',buttons:['取消','备份当前资料并恢复'],defaultId:0,cancelId:0,noLink:true});
    if(confirmation.response!==1)return{status:'cancelled'};
    return{status:'imported',data:await store.importData(validated)};
  });
  handle('notification:test',()=>{
    const supported=Notification.isSupported();
    if(supported&&!testMode){
      const n=new Notification({title:'重要日子',body:'这是一条测试通知。你可以在这里收到生日和纪念日提醒。',silent:false});
      n.on('click',showWindow);
      n.on('failed',()=>{reminderError='测试通知未能发出，请检查系统通知设置。';});
      n.on('show',()=>{reminderError=undefined;});
      n.show();
    }
    return{supported};
  });
}
async function checkReminders(){
  if(checking)return;checking=true;
  const now=new Date();const previous=lastCheck;lastCheck=now;
  try{
    if(!Notification.isSupported())return;
    const due=dueNotifications(store.snapshot(),now,previous);
    for(const item of due){
      // Persist the receipt before dispatch so a crash/relaunch cannot create a notification loop.
      await store.markNotified(item.key,now);
      if(!testMode){
        const days=item.occurrence.daysUntil;
        const notification=new Notification({title:`${item.person.name} · ${item.event.title}`,body:days===0?'今天是这个重要的日子。':`还有 ${days} 天，${item.occurrence.date}。`,silent:false});
        notification.on('click',showWindow);
        notification.on('failed',()=>{reminderError='最近一次系统通知未能发出，请检查系统通知设置。';});
        notification.show();
      }
    }
  }catch{
    reminderError='提醒检查未完成，资料已保留。请重新打开应用或检查资料目录的可写权限。';
    process.stderr.write('[ImportantDays] Reminder check failed; data retained.\n');
  }
  finally{checking=false;}
}
if(singleInstance){
  app.on('second-instance',showWindow);
  app.whenReady().then(async()=>{
    if(process.platform==='darwin')app.dock?.setIcon(iconPath);
    store=new DataStore(app.getPath('userData'));
    try{await store.initialize();}catch{
      dialog.showErrorBox('资料读取失败','现有资料已保留，应用不会覆盖它。请检查资料文件或从备份恢复后再打开。');app.quit();return;
    }
    Menu.setApplicationMenu(Menu.buildFromTemplate([
      ...(process.platform==='darwin'?[{label:'重要日子',submenu:[{role:'about' as const},{type:'separator' as const},{role:'hide' as const},{role:'hideOthers' as const},{type:'separator' as const},{label:'退出重要日子',accelerator:'Cmd+Q',click:()=>{quitting=true;app.quit();}}]}]:[]),
      {label:'编辑',submenu:[{role:'undo'},{role:'redo'},{type:'separator'},{role:'cut'},{role:'copy'},{role:'paste'},{role:'selectAll'}]},
      {label:'窗口',submenu:[{role:'minimize'},{label:'显示主窗口',click:showWindow}]},
    ]));
    registerIPC();createTray();createWindow();lastCheck=new Date();timer=setInterval(()=>void checkReminders(),15000);
    app.on('activate',showWindow);
  });
}
app.on('before-quit',()=>{quitting=true;if(timer)clearInterval(timer);});
app.on('window-all-closed',()=>{if(!tray)app.quit();});
