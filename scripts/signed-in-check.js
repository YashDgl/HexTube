'use strict';

// Verifies the sidebar Downloads shortcut against a COPY of the real signed-in
// profile (YouTube's signed-in guide differs from the unsigned guide).
// Run: electron scripts/signed-in-check.js
const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');

const PROJECT = path.join(__dirname, '..');
const REAL_PROFILE = path.join(app.getPath('appData'), 'HexTube');
const TEMP_PROFILE = path.join(os.tmpdir(), 'hextube-signed-in-check-profile');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

app.setPath('userData', TEMP_PROFILE);
app.on('window-all-closed', (e) => e.preventDefault());

let cfg = {};
try {
  cfg = JSON.parse(fs.readFileSync(path.join(REAL_PROFILE, 'config.json'), 'utf8'));
} catch {}
ipcMain.handle('settings:public', () => ({
  adFree: cfg.adFree !== false,
  sponsorBlock: cfg.sponsorBlock || { enabled: false, categories: [] },
  returnDislike: Boolean(cfg.returnDislike),
  dearrow: cfg.dearrow || {},
  filters: cfg.filters || {},
  appearance: cfg.appearance || {},
  player: cfg.player || {},
  page: cfg.page || {},
  privacy: cfg.privacy || {},
  series: cfg.series || {},
  downloadButton: Boolean(cfg.downloadButton),
}));
ipcMain.handle('extras:sponsorblock', async () => []);
ipcMain.handle('extras:dislikes', async () => null);
ipcMain.handle('extras:dearrow', async () => ({}));
ipcMain.on('nav:offlineLibrary', () => {});

function copyProfile() {
  try { fs.rmSync(TEMP_PROFILE, { recursive: true, force: true }); } catch {}
  fs.mkdirSync(TEMP_PROFILE, { recursive: true });
  if (!fs.existsSync(REAL_PROFILE)) return;
  for (const entry of fs.readdirSync(REAL_PROFILE, { withFileTypes: true })) {
    if (entry.name === 'offline') continue;
    const src = path.join(REAL_PROFILE, entry.name);
    const dst = path.join(TEMP_PROFILE, entry.name);
    try { fs.cpSync(src, dst, { recursive: true, force: true }); } catch {}
  }
}

app.whenReady().then(async () => {
  copyProfile();
  const consoleErrors = [];
  const win = new BrowserWindow({
    show: false, width: 1400, height: 900,
    webPreferences: {
      preload: path.join(PROJECT, 'src', 'preload', 'youtube.js'),
      partition: 'persist:youtube',
      contextIsolation: true, nodeIntegration: false, sandbox: true,
    },
  });
  win.webContents.on('console-message', (e, level, message) => {
    if (level >= 3 && /insertBefore|NotFoundError|Failed to execute/i.test(message)) consoleErrors.push(message);
  });
  win.loadURL('https://www.youtube.com/').catch(() => {});
  let data = {};
  const deadline = Date.now() + 45000;
  while (Date.now() < deadline) {
    data = await win.webContents.executeJavaScript(`(() => {
      const ours = document.querySelector('.ytd-desktop-offline-entry');
      const entries = Array.from(document.querySelectorAll('ytd-guide-entry-renderer'));
      const wl = entries.find(el => /Watch Later/i.test(el.textContent||''));
      const subs = entries.find(el => /^Subscriptions/i.test((el.textContent||'').trim()));
      const native = document.querySelector('ytd-guide-downloads-entry-renderer, ytd-guide-entry-renderer#downloads-entry');
      const r = ours ? ours.getBoundingClientRect() : null;
      const signedIn = Boolean(wl);
      return {
        hasOurs: Boolean(ours),
        visibleHeight: r ? Math.round(r.height) : 0,
        between: !signedIn || Boolean(subs && ours &&
          wl.getBoundingClientRect().top < r.top && r.top < subs.getBoundingClientRect().top),
        nativeHidden: !native || getComputedStyle(native).display === 'none',
        signedIn,
        bodyLen: (document.body.innerText||'').length,
      };
    })()`, true).catch((e) => ({ error: String(e) }));
    if (data.hasOurs && data.visibleHeight > 0 && data.nativeHidden && data.between && data.bodyLen > 150) break;
    await sleep(2000);
  }

  const result = {
    ok: Boolean(data.hasOurs && data.visibleHeight > 0 && data.between && data.nativeHidden && consoleErrors.length === 0),
    ...data,
    consoleErrors: consoleErrors.slice(0, 3),
  };
  fs.writeFileSync(path.join(os.tmpdir(), 'hextube-signed-in-check.json'), JSON.stringify(result, null, 2), 'utf8');
  console.log('SIGNED_IN_CHECK ' + JSON.stringify(result));
  win.destroy();
  setTimeout(() => app.quit(), 400);
});
