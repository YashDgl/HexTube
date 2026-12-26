'use strict';

// Background capture of sanitized HexTube screenshots for the promo video and
// landing-page gallery. Uses a brand-new empty profile — NEVER the user's real
// signed-in profile — and synthetic demo media, so no personal details appear.
// Run: electron scripts/promo-capture.js
const { app, BrowserWindow, ipcMain, session } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');

const PROJECT = path.join(__dirname, '..');
const RENDERER = path.join(PROJECT, 'src', 'renderer');
const PRELOAD = path.join(PROJECT, 'src', 'preload');
const OUT = path.join(PROJECT, 'docs', 'screenshots');
const PROFILE = path.join(os.tmpdir(), 'hextube-promo-profile');
const SAMPLE_VIDEO = path.join(os.tmpdir(), 'hextube-promo-sample.mp4');
const SAMPLE_THUMB = path.join(os.tmpdir(), 'hextube-promo-thumb.png');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

app.setPath('userData', PROFILE);
app.on('window-all-closed', (e) => e.preventDefault());

const cfg = JSON.parse(JSON.stringify(require('../src/main/config').DEFAULT_CONFIG));
cfg.series.enabled = true;
cfg.player.volumeBoost = true;
cfg.privacy.ghostMode = true;

const thumbDataUri = fs.existsSync(SAMPLE_THUMB)
  ? 'data:image/png;base64,' + fs.readFileSync(SAMPLE_THUMB).toString('base64')
  : '';

const SAMPLE_ITEMS = [
  { id: 'sample-1', title: 'HexTube Offline Sample — 1080p', channel: 'HexTube Demo', quality: '1080p', duration: 42, size: 8420000, thumb: thumbDataUri },
  { id: 'sample-2', title: 'Getting Started with HexTube', channel: 'HexTube Demo', quality: '720p', duration: 128, size: 16400000, thumb: thumbDataUri },
];

const SAMPLE_JOBS = [
  {
    id: 'job-1', title: 'HexTube Offline Sample — 1080p', status: 'completed',
    quality: '1080', qualityLabel: '1080p', offline: true, progress: 100,
    totalBytes: 8420000, downloadedBytes: 8420000,
    completedAt: Date.now(), createdAt: Date.now() - 60000,
    fileName: 'HexTube_Sample_1080p.mp4',
  },
  {
    id: 'job-2', title: 'Getting Started with HexTube', status: 'completed',
    quality: '720', qualityLabel: '720p', offline: false, progress: 100,
    totalBytes: 16400000, downloadedBytes: 16400000,
    completedAt: Date.now() - 120000, createdAt: Date.now() - 180000,
    fileName: 'HexTube_Getting_Started_720p.mp4',
  },
];

ipcMain.handle('app:state', () => ({
  canGoBack: true, canGoForward: false, loading: false,
  isVideo: true, alwaysOnTop: false, activeDownloads: 0, splash: false,
}));
ipcMain.handle('settings:get', () => cfg);
ipcMain.handle('settings:public', () => cfg);
ipcMain.handle('settings:versions', async () => ({
  app: '1.0.4', electron: process.versions.electron,
  chrome: process.versions.chrome, node: process.versions.node,
  ytdlp: '2026.12.12', packaged: false,
}));
ipcMain.handle('settings:downloadsFolder', () => 'C:\\Users\\Public\\Videos\\HexTube');
ipcMain.handle('settings:openFolder', () => {});
ipcMain.handle('settings:chooseFolder', () => null);
ipcMain.handle('settings:export', () => false);
ipcMain.handle('settings:import', () => null);
ipcMain.handle('settings:reset', () => cfg);
ipcMain.handle('settings:set', (e, key, value) => cfg);
ipcMain.handle('downloads:list', () => SAMPLE_JOBS);
ipcMain.handle('downloads:outputDir', () => 'C:\\Users\\Public\\Videos\\HexTube');
ipcMain.handle('downloads:offlineDir', () => 'C:\\Users\\Public\\Videos\\HexTube\\Offline');
ipcMain.handle('downloads:start', () => null);
ipcMain.handle('library:list', () => SAMPLE_ITEMS);
ipcMain.handle('library:delete', () => true);
ipcMain.handle('offline:delete', () => true);
ipcMain.handle('mini:info', () => ({ title: 'HexTube Mini Player', videoId: 'jNQXAC9IVRw' }));
ipcMain.handle('extras:sponsorblock', async () => []);
ipcMain.handle('extras:dislikes', async () => ({ likes: 42000, dislikes: 1200 }));
ipcMain.handle('extras:dearrow', async () => ({}));
for (const channel of [
  'download:menu', 'download:menuForId', 'nav:offlineLibrary', 'window:downloads',
  'window:settings', 'window:mini', 'window:pin', 'window:control', 'menu:show',
  'nav', 'nav:search', 'toolbar:search', 'library:play', 'library:openDownloads',
  'library:retry', 'offline:chrome', 'offline:close', 'downloads:playOffline',
  'downloads:cancel', 'downloads:retry', 'downloads:remove', 'downloads:openFolder',
  'downloads:openFile', 'downloads:openDir', 'downloads:clearCompleted',
  'mini:close', 'mini:openInApp', 'settings:openExternal', 'app:openExternal',
  'toast:action', 'state',
]) ipcMain.on(channel, () => {});

function createWindow({ width = 1440, height = 1000, preload, partition, titleBarStyle = 'default' }) {
  return new BrowserWindow({
    show: false, width, height,
    backgroundColor: '#0f0f0f',
    titleBarStyle,
    ...(titleBarStyle === 'hidden' ? { titleBarOverlay: { color: '#0f0f0f', symbolColor: '#f1f1f1', height: 44 } } : {}),
    webPreferences: {
      preload,
      ...(partition ? { partition } : {}),
      contextIsolation: true, nodeIntegration: false, sandbox: true,
    },
  });
}

async function shot(name, win) {
  const image = await win.webContents.capturePage();
  fs.writeFileSync(path.join(OUT, name), image.toPNG());
  console.log('CAPTURED ' + name + ' ' + image.getSize().width + 'x' + image.getSize().height);
}

async function captureWeb(name, url, partition, extraWait = 14000) {
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const win = createWindow({ preload: path.join(PRELOAD, 'youtube.js'), partition });
    await win.loadURL(url).catch(() => {});
    await sleep(extraWait);
    const offline = await win.webContents.executeJavaScript(
      /Connect to the internet|No internet connection/i.test(document.body.innerText || '')
    ).catch(() => false);
    if (!offline) {
      await shot(name, win);
      win.destroy();
      return;
    }
    console.log('RETRY ' + name + ' offline page');
    win.destroy();
    await sleep(3000);
  }
  const win = createWindow({ preload: path.join(PRELOAD, 'youtube.js'), partition });
  await win.loadURL(url).catch(() => {});
  await sleep(extraWait);
  await shot(name, win);
  win.destroy();
}

async function captureLocal(name, html, preload, opts = {}) {
  const win = createWindow({ preload: path.join(PRELOAD, preload), ...opts });
  await win.loadFile(path.join(RENDERER, html), opts.query ? { query: opts.query } : undefined);
  if (opts.splashDone) {
    await sleep(400);
    win.webContents.send('splash:done');
  }
  await sleep(opts.wait || 1200);
  await shot(name, win);
  win.destroy();
}

app.whenReady().then(async () => {
  try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch {}
  fs.mkdirSync(OUT, { recursive: true });

  const ses = session.fromPartition('persist:youtube');
  const BLOCK = [
    '*://*.doubleclick.net/*', '*://*.googleadservices.com/*', '*://*.googlesyndication.com/*',
    '*://*.googleadexchange.com/*', '*://*.2mdn.net/*', '*://adservice.google.com/*',
    '*://www.google.com/pagead/*', '*://www.youtube.com/pagead/*', '*://*.youtube.com/pagead/*',
    '*://www.youtube.com/api/stats/ads*', '*://*.youtube.com/api/stats/ads*',
    '*://www.youtube.com/get_midroll_info*', '*://*.youtube.com/get_midroll_info*',
  ];
  ses.webRequest.onBeforeRequest({ urls: BLOCK }, (d, cb) => cb({ cancel: true }));

  // Real HexTube toolbar (full-size window, splash dismissed; promo-finish crops top 48px).
  await captureLocal('00-toolbar.png', 'shell/index.html', 'shell.js', {
    height: 900, splashDone: true, wait: 1200,
  });

  await captureWeb('01-home.png', 'https://www.youtube.com/', 'persist:youtube');
  await captureWeb('02-watch.png', 'https://www.youtube.com/watch?v=jNQXAC9IVRw', 'persist:youtube');
  await captureWeb('03-search.png', 'https://www.youtube.com/results?search_query=open+source+electron', 'persist:youtube');

  await captureLocal('04-settings.png', 'settings/index.html', 'settings.js', { height: 900 });
  await captureLocal('05-offline-library.png', 'library/index.html', 'library.js', { height: 900 });
  await captureLocal('07-downloads.png', 'downloads/index.html', 'downloads.js', { height: 900 });
  await captureLocal('08-mini-player.png', 'mini/index.html', 'mini.js', { width: 420, height: 260 });

  const fileUrl = fs.existsSync(SAMPLE_VIDEO) ? 'file:///' + SAMPLE_VIDEO.replace(/\\/g, '/') : '';
  await captureLocal('06-offline-player.png', 'offline/index.html', 'offline.js', {
    width: 1280, height: 720, titleBarStyle: 'hidden', wait: 2500,
    query: { file: fileUrl, title: 'HexTube Offline Sample — 1080p' },
  });

  console.log('PROMO_CAPTURE_DONE');
  setTimeout(() => app.quit(), 300);
});
