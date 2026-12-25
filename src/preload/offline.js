'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('offlinePlayer', {
  deleteVideo: (idOrPath) => ipcRenderer.invoke('offline:delete', idOrPath),
  setChrome: (visible) => ipcRenderer.send('offline:chrome', Boolean(visible)),
  close: () => ipcRenderer.send('offline:close'),
  getSettings: () => ipcRenderer.invoke('settings:public'),
  onSettings: (callback) => {
    const handler = (event, config) => callback(config);
    ipcRenderer.on('settings:update', handler);
    return () => ipcRenderer.removeListener('settings:update', handler);
  },
});
