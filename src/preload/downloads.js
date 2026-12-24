'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('downloads', {
  list: () => ipcRenderer.invoke('downloads:list'),
  outputDir: () => ipcRenderer.invoke('downloads:outputDir'),
  offlineDir: () => ipcRenderer.invoke('downloads:offlineDir'),
  start: (quality, offline) => ipcRenderer.invoke('downloads:start', quality, Boolean(offline)),
  playOffline: (id) => ipcRenderer.send('downloads:playOffline', id),
  cancel: (id) => ipcRenderer.send('downloads:cancel', id),
  retry: (id) => ipcRenderer.send('downloads:retry', id),
  remove: (id) => ipcRenderer.send('downloads:remove', id),
  openFolder: (id) => ipcRenderer.send('downloads:openFolder', id),
  openFile: (id) => ipcRenderer.send('downloads:openFile', id),
  openDir: () => ipcRenderer.send('downloads:openDir'),
  clearCompleted: () => ipcRenderer.send('downloads:clearCompleted'),
  onUpdate: (callback) => {
    const handler = (event, job) => callback(job);
    ipcRenderer.on('downloads:update', handler);
    return () => ipcRenderer.removeListener('downloads:update', handler);
  },
  onRemoved: (callback) => {
    const handler = (event, id) => callback(id);
    ipcRenderer.on('downloads:removed', handler);
    return () => ipcRenderer.removeListener('downloads:removed', handler);
  },
  onSettings: (callback) => {
    const handler = (event, config) => callback(config);
    ipcRenderer.on('settings:update', handler);
    return () => ipcRenderer.removeListener('settings:update', handler);
  },
});
