'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('settings', {
  get: () => ipcRenderer.invoke('settings:get'),
  set: (key, value) => ipcRenderer.invoke('settings:set', key, value),
  reset: () => ipcRenderer.invoke('settings:reset'),
  export: () => ipcRenderer.invoke('settings:export'),
  import: () => ipcRenderer.invoke('settings:import'),
  chooseFolder: () => ipcRenderer.invoke('settings:chooseFolder'),
  versions: () => ipcRenderer.invoke('settings:versions'),
  getPublic: () => ipcRenderer.invoke('settings:public'),
  checkUpdates: (force) => ipcRenderer.invoke('updates:check', Boolean(force)),
  installUpdates: () => ipcRenderer.send('updates:install'),
  downloadsFolder: () => ipcRenderer.invoke('settings:downloadsFolder'),
  openFolder: () => ipcRenderer.invoke('settings:openFolder'),
  openExternal: (url) => ipcRenderer.send('settings:openExternal', url),
  onUpdate: (callback) => {
    const handler = (event, config) => callback(config);
    ipcRenderer.on('settings:update', handler);
    return () => ipcRenderer.removeListener('settings:update', handler);
  },
});
