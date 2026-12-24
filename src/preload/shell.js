'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('desktop', {
  getState: () => ipcRenderer.invoke('app:state'),
  onState: (callback) => {
    const handler = (event, state) => callback(state);
    ipcRenderer.on('state', handler);
    return () => ipcRenderer.removeListener('state', handler);
  },
  onSplashDone: (callback) => {
    const handler = () => callback();
    ipcRenderer.on('splash:done', handler);
    return () => ipcRenderer.removeListener('splash:done', handler);
  },
  onSearchExpanded: (callback) => {
    const handler = (event, expanded) => callback(expanded);
    ipcRenderer.on('search:expanded', handler);
    return () => ipcRenderer.removeListener('search:expanded', handler);
  },
  onFocusSearch: (callback) => {
    const handler = () => callback();
    ipcRenderer.on('search:focus', handler);
    return () => ipcRenderer.removeListener('search:focus', handler);
  },
  nav: (action) => ipcRenderer.send('nav', action),
  search: (query) => ipcRenderer.send('nav:search', query),
  setSearchExpanded: (expanded) => ipcRenderer.send('toolbar:search', Boolean(expanded)),
  downloadMenu: () => ipcRenderer.send('download:menu'),
  openDownloads: () => ipcRenderer.send('window:downloads'),
  openSettings: () => ipcRenderer.send('window:settings'),
  openMini: () => ipcRenderer.send('window:mini'),
  togglePin: () => ipcRenderer.send('window:pin'),
  showMenu: () => ipcRenderer.send('menu:show'),
  windowControl: (action) => ipcRenderer.send('window:control', action),
});
