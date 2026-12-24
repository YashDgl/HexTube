'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('offlinePlayer', {
  deleteVideo: (idOrPath) => ipcRenderer.invoke('offline:delete', idOrPath),
  setChrome: (visible) => ipcRenderer.send('offline:chrome', Boolean(visible)),
  close: () => ipcRenderer.send('offline:close'),
});
