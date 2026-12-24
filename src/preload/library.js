'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('offlineLibrary', {
  list: () => ipcRenderer.invoke('library:list'),
  play: (id) => ipcRenderer.send('library:play', id),
  remove: (id) => ipcRenderer.invoke('library:delete', id),
  openDownloads: () => ipcRenderer.send('library:openDownloads'),
  retry: () => ipcRenderer.send('library:retry'),
  onChanged: (callback) => {
    const handler = () => callback();
    ipcRenderer.on('library:changed', handler);
    return () => ipcRenderer.removeListener('library:changed', handler);
  },
});
