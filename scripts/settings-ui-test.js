'use strict';

const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('node:path');
const cfg = require('../src/main/config');

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

app.whenReady().then(async () => {
  ipcMain.handle('settings:get', () => cfg.getConfig());
  ipcMain.handle('settings:set', (event, key, value) => cfg.setSetting(key, value, { immediate: true }));
  ipcMain.handle('settings:reset', () => cfg.resetConfig({ immediate: true }));
  ipcMain.handle('settings:versions', () => ({ app: '1.0.0', packaged: false }));
  ipcMain.handle('settings:downloadsFolder', () => 'C:\\Videos');
  ipcMain.handle('settings:openFolder', () => '');
  ipcMain.handle('settings:export', () => true);
  ipcMain.handle('settings:import', () => null);
  ipcMain.on('settings:openExternal', () => {});

  const win = new BrowserWindow({ show: false, webPreferences: { preload: path.join(__dirname, '..', 'src', 'preload', 'settings.js'), contextIsolation: true, nodeIntegration: false, sandbox: true } });
  const errors = [];
  win.webContents.on('console-message', (event, level, message) => {
    if (level >= 2) errors.push(message);
  });
  win.webContents.on('render-process-gone', (event, details) => errors.push(`renderer gone: ${details.reason}`));

  try {
    await win.loadFile(path.join(__dirname, '..', 'src', 'renderer', 'settings', 'index.html'));
    await sleep(1500);
    const before = await win.webContents.executeJavaScript(`(() => ({
      hasApi: Boolean(window.settings),
      bound: document.querySelectorAll('[data-key]').length,
      categories: document.querySelectorAll('.cat-btn').length,
      dearrowVisible: Boolean(document.querySelector('#sec-dearrow')),
      amoled: document.querySelector('[data-key="appearance.amoled"]').checked,
    }))()`, true);
    await win.webContents.executeJavaScript(`document.querySelector('[data-key="appearance.amoled"]').click()`, true);
    await sleep(500);
    const after = await win.webContents.executeJavaScript(`(() => ({
      amoledUi: document.querySelector('[data-key="appearance.amoled"]').checked,
      amoledConfig: null,
    }))()`, true);
    after.amoledConfig = cfg.getConfig().appearance.amoled;
    console.log('SETTINGS_UI_TEST ' + JSON.stringify({ before, after, errors }));
  } catch (err) {
    console.error('SETTINGS_UI_ERROR', err && err.stack ? err.stack : err);
  } finally {
    cfg.resetConfig({ immediate: true });
    setTimeout(() => app.quit(), 100);
  }
});
