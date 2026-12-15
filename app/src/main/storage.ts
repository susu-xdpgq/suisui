import { mkdir, readFile, writeFile, rename, stat } from 'node:fs/promises';
import { preserveDeliveredYears } from './scheduler';
import { dirname, join } from 'node:path';
import { randomUUID } from 'node:crypto';
import type { AppData } from '../shared/types';
import { receiptTime } from '../shared/receipts';
import { parseBackup, validatePeople } from '../shared/validation';

export function emptyData(): AppData { return {schemaVersion:1,people:[],notificationHistory:{}}; }
export const MAX_DATA_BYTES=20*1024*1024;
export async function writeAtomic(destination: string, contents: string): Promise<void> {
  const temporary = join(dirname(destination), `important-days-${randomUUID()}.pending`);
  await writeFile(temporary, contents, { encoding: 'utf8', flag: 'wx', mode: 0o600 });
  await rename(temporary, destination);
}
export class DataStore {
  private state: AppData = emptyData();
  private queue: Promise<unknown> = Promise.resolve();
  readonly filePath: string;
  /** False when this computer had no data file at startup: a first run, or the file is gone. */
  existed = true;
  constructor(readonly directory: string) { this.filePath=join(directory,'people.json'); }
  async initialize(): Promise<void> {
    await mkdir(this.directory,{recursive:true});
    let raw: string;
    try {
      if((await stat(this.filePath)).size>MAX_DATA_BYTES) throw new Error('资料文件超过 20 MB，请保留文件并联系维护者。');
      raw=await readFile(this.filePath,'utf8');
    }
    catch(error) { if((error as NodeJS.ErrnoException).code==='ENOENT') { this.existed=false; return; } throw error; }
    if(Buffer.byteLength(raw)>MAX_DATA_BYTES) throw new Error('资料文件超过安全读取大小，请先保留文件并联系维护者。');
    const parsed=JSON.parse(raw) as Record<string,unknown>;
    const validated=parseBackup(parsed);
    const history:Record<string,string>={};
    if(parsed.notificationHistory && typeof parsed.notificationHistory==='object' && !Array.isArray(parsed.notificationHistory)) {
      for(const [key,value] of Object.entries(parsed.notificationHistory).slice(-30000)) {
        if(/^[a-f0-9]{64}$/.test(key) && typeof value==='string' && Number.isFinite(Date.parse(value))) history[key]=value;
      }
    }
    this.state={...validated,notificationHistory:history};
    preserveDeliveredYears(this.state);
  }
  snapshot(): AppData { return structuredClone(this.state); }
  private mutate(update:(current:AppData)=>AppData|Promise<AppData>): Promise<AppData> {
    const task=this.queue.then(async()=>{
      const next=await update(this.snapshot());
      const serialized=JSON.stringify(next,null,2);
      if(Buffer.byteLength(serialized)>MAX_DATA_BYTES) throw new Error('资料总量超过 20 MB，本次未保存；请缩短备注后重试。');
      // Write a complete sibling first; a failed write never overwrites the last good file.
      await writeAtomic(this.filePath, serialized);
      this.state=next;
      return this.snapshot();
    });
    this.queue=task.catch(()=>undefined);
    return task;
  }
  savePeople(input:unknown):Promise<AppData> {
    const people=validatePeople(input);
    return this.mutate(current=>({...current,people}));
  }
  markNotified(key:string,at:Date):Promise<AppData> {
    return this.mutate(current=>{
      current.notificationHistory[key]=receiptTime(at);
      const entries=Object.entries(current.notificationHistory);
      if(entries.length>30000) current.notificationHistory=Object.fromEntries(entries.slice(-30000));
      return current;
    });
  }
  markExported(personId:string,eventId:string,throughYear:number):Promise<AppData> {
    return this.mutate(current=>{
      const event=current.people.find(p=>p.id===personId)?.events.find(e=>e.id===eventId);
      if(event) event.calendarExport={at:new Date().toISOString(),throughYear};
      return current;
    });
  }
  async importData(input:unknown):Promise<AppData> {
    const imported=parseBackup(input);
    return this.mutate(async current=>{
      // Keep this computer's delivery receipts; parseBackup already dropped the receipts stored in the backup file.
      await this.writeBackup(current);
      return {...imported,notificationHistory:current.notificationHistory};
    });
  }
  async preserveBackup():Promise<string> {
    const task=this.queue.then(()=>this.writeBackup(this.snapshot()));
    this.queue=task.catch(()=>undefined);
    return task;
  }
  private async writeBackup(data:AppData):Promise<string> {
    const destination=join(this.directory,`before-import-${Date.now()}-${randomUUID().slice(0,8)}.json`);
    await writeFile(destination,JSON.stringify(data,null,2),'utf8');
    return destination;
  }
}
