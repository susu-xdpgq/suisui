import { contextBridge, ipcRenderer } from 'electron';
import type { DesktopAPI } from '../shared/types';
const api: DesktopAPI = {
  getState: () => ipcRenderer.invoke('data:get'),
  savePeople: people => ipcRenderer.invoke('data:save-people', people),
  getInfo: () => ipcRenderer.invoke('app:info'),
  exportCalendar: (personId,eventId) => ipcRenderer.invoke('calendar:export',personId,eventId),
  openExportedCalendar: () => ipcRenderer.invoke('calendar:open-last'),
  connectCalendar: (create,placeId) => ipcRenderer.invoke('calendar:connect',create,placeId),
  calendarSettled: () => ipcRenderer.invoke('calendar:settled'),
  openCalendarSettings: () => ipcRenderer.invoke('calendar:open-settings'),
  exportBackup: () => ipcRenderer.invoke('backup:export'),
  importBackup: () => ipcRenderer.invoke('backup:import'),
  testNotification: () => ipcRenderer.invoke('notification:test'),
};
contextBridge.exposeInMainWorld('importantDays', api);
