'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('mini', {
  getInfo: () => ipcRenderer.invoke('mini:info'),
  close: () => ipcRenderer.send('mini:close'),
  openInApp: () => ipcRenderer.send('mini:openInApp'),
});
