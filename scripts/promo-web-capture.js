'use strict';

// Captures the three live YouTube views using the exact reliable pattern from
// scripts/ui-check.js. Fresh empty profile — no personal data.
const { app, BrowserWindow, ipcMain, session } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');

const PROJECT = path.join(__dirname, '..');
const OUT = path.join(PROJECT, 'docs', 'screenshots');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
app.setPath('userData', path.join(os.tmpdir(), 'hextube-promo-web-profile'));
app.on('window-all-closed', (event) => event.preventDefault());

const cfg = JSON.parse(JSON.stringify(require('../src/main/config').DEFAULT_CONFIG));
ipcMain.handle('settings:public', () => cfg);
ipcMain.handle('extras:sponsorblock', async () => []);
ipcMain.handle('extras:dislikes', async () => null);
ipcMain.handle('extras:dearrow', async () => ({}));

const BLOCK = [
  '*://*.doubleclick.net/*', '*://*.googleadservices.com/*', '*://*.googlesyndication.com/*',
  '*://*.googleadexchange.com/*', '*://*.2mdn.net/*', '*://adservice.google.com/*',
  '*://www.google.com/pagead/*', '*://www.youtube.com/pagead/*', '*://*.youtube.com/pagead/*',
  '*://www.youtube.com/api/stats/ads*', '*://*.youtube.com/api/stats/ads*',
  '*://www.youtube.com/get_midroll_info*', '*://*.youtube.com/get_midroll_info*',
];

async function save(win, name) {
  const image = await win.webContents.capturePage();
  fs.writeFileSync(path.join(OUT, name), image.toPNG());
  fs.appendFileSync(path.join(os.tmpdir(), 'hextube-promo-web.log'),
    `${new Date().toISOString()} CAPTURED ${name} ${image.getSize().width}x${image.getSize().height}\r\n`);
}

app.whenReady().then(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const ses = session.fromPartition('persist:ui-check');
  ses.webRequest.onBeforeRequest({ urls: BLOCK }, (details, callback) => callback({ cancel: true }));
  const win = new BrowserWindow({
    show: false, width: 1400, height: 900,
    webPreferences: {
      preload: path.join(PROJECT, 'src', 'preload', 'youtube.js'),
      partition: 'persist:ui-check',
      contextIsolation: true, nodeIntegration: false, sandbox: true,
    },
  });

  try {
    win.loadURL('https://www.youtube.com/watch?v=jNQXAC9IVRw').catch(() => {});
    await sleep(20000);
    await save(win, '02-watch.png');

    win.loadURL('https://www.youtube.com/').catch(() => {});
    await sleep(20000);
    await save(win, '01-home.png');

    win.loadURL('https://www.youtube.com/results?search_query=open+source+electron').catch(() => {});
    await sleep(20000);
    await save(win, '03-search.png');
  } catch {}

  fs.appendFileSync(path.join(os.tmpdir(), 'hextube-promo-web.log'), 'DONE\r\n');
  win.destroy();
  setTimeout(() => app.quit(), 300);
});
