'use strict';

const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('node:path');

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
app.on('window-all-closed', (event) => event.preventDefault());

let played = null;
ipcMain.handle('library:list', () => [{
  id: 'offline-1', title: 'Offline sample', channel: 'Test', quality: 'In-app · 1080p',
  duration: 120, size: 1024 * 1024, thumb: '', filePath: 'C:\\test.mp4',
}]);
ipcMain.handle('library:delete', (event, id) => { played = `deleted:${id}`; return true; });
ipcMain.on('library:play', (event, id) => { played = id; });
ipcMain.on('library:openDownloads', () => {});
ipcMain.on('library:retry', () => {});

app.whenReady().then(async () => {
  const win = new BrowserWindow({
    show: false,
    webPreferences: {
      preload: path.join(__dirname, '..', 'src', 'preload', 'youtube.js'),
      contextIsolation: true, nodeIntegration: false, sandbox: true,
    },
  });
  const errors = [];
  win.webContents.on('console-message', (event, level, message) => { if (level >= 2) errors.push(message); });
  await win.loadFile(path.join(__dirname, '..', 'src', 'renderer', 'library', 'index.html'));
  await sleep(500);
  const info = await win.webContents.executeJavaScript(`(async () => {
    const card = document.querySelector('.item');
    const del = card && card.querySelector('.del-btn');
    if (del) { del.click(); del.click(); }
    await new Promise(r => setTimeout(r, 300));
    return { cards: document.querySelectorAll('.item').length, delButton: Boolean(del) };
  })()`, true);
  await sleep(200);
  console.log('LIBRARY_TEST ' + JSON.stringify({ info, played, errors }));
  win.destroy();
  setTimeout(() => app.quit(), 100);
});
