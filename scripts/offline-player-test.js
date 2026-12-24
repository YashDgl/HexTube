'use strict';

const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('node:path');

const fs = require('node:fs');
const { pathToFileURL } = require('node:url');

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
app.on('window-all-closed', (event) => event.preventDefault());

let deleted = null;
let closed = false;
ipcMain.handle('offline:delete', (event, id) => { deleted = id; return true; });
ipcMain.on('offline:chrome', () => {});
ipcMain.on('offline:close', () => { closed = true; });

app.whenReady().then(async () => {
  const win = new BrowserWindow({
    show: false,
    webPreferences: {
      preload: path.join(__dirname, '..', 'src', 'preload', 'offline.js'),
      webSecurity: false, contextIsolation: true, nodeIntegration: false, sandbox: true,
    },
  });
  const errors = [];
  win.webContents.on('console-message', (event, level, message) => { if (level >= 2) errors.push(message); });
  const baseData = process.env.APPDATA || '';
  const offlineDir = ['HexTube', 'YouTube Desktop']
    .map((name) => path.join(baseData, name, 'offline'))
    .find((dir) => fs.existsSync(dir)) || path.join(baseData, 'HexTube', 'offline');
  const sample = fs.existsSync(offlineDir)
    ? fs.readdirSync(offlineDir).find((name) => /\.(mp4|mkv|webm)$/i.test(name))
    : null;
  const sampleUrl = sample ? pathToFileURL(path.join(offlineDir, sample)).href : 'file:///C:/test.mp4';
  await win.loadFile(path.join(__dirname, '..', 'src', 'renderer', 'offline', 'index.html'), {
    query: { file: sampleUrl, title: sample || 'Offline sample' },
  });
  await sleep(1500);
  const info = await win.webContents.executeJavaScript(`(async () => {
    const stage = document.getElementById('stage');
    const player = document.getElementById('player');
    const pausedBefore = stage.classList.contains('paused');
    await player.play().catch(() => {});
    await new Promise(r => setTimeout(r, 400));
    const playingState = { paused: stage.classList.contains('paused'), idle: stage.classList.contains('idle') };
    stage.dispatchEvent(new MouseEvent('mousemove', { bubbles: true }));
    await new Promise(r => setTimeout(r, 2700));
    const afterIdle = stage.classList.contains('idle');
    return {
      hasApi: Boolean(window.offlinePlayer),
      controls: ['btn-play','btn-back','btn-fwd','progress-bar','volume','btn-settings','btn-loop','btn-pip','btn-full','btn-delete-menu'].every(id => Boolean(document.getElementById(id))),
      topDelete: Boolean(document.getElementById('btn-delete')),
      pausedBefore, playingState, afterIdle
    };
  })()`, true);
  await win.webContents.executeJavaScript(`(() => {
    document.getElementById('btn-settings').click();
    const b = document.getElementById('btn-delete-menu');
    b.click(); b.click();
  })()`, true);
  await sleep(300);
  console.log('OFFLINE_PLAYER_TEST ' + JSON.stringify({ info, deleted, closed, errors }));
  win.destroy();
  setTimeout(() => app.quit(), 100);
});
