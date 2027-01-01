'use strict';

// Automated live YouTube UI compatibility check for HexTube.
// Run: npm run ui-check
const { app, BrowserWindow, ipcMain, session } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
app.setPath('userData', path.join(os.tmpdir(), 'hextube-ui-check'));
app.on('window-all-closed', (event) => event.preventDefault());

// Use the real user's settings (read-only) so the check matches their app.
let settings = { adFree: true, sponsorBlock: { enabled: true, categories: ['sponsor'] }, returnDislike: true };
try {
  const real = path.join(app.getPath('appData'), 'HexTube', 'config.json');
  if (fs.existsSync(real)) settings = { ...settings, ...JSON.parse(fs.readFileSync(real, 'utf8')) };
} catch {}
ipcMain.handle('settings:public', () => settings);
ipcMain.handle('extras:sponsorblock', async () => []);
ipcMain.handle('extras:dislikes', async () => null);
ipcMain.handle('extras:dearrow', async () => ({}));

const BLOCK = [
  '*://*.doubleclick.net/*', '*://*.googleadservices.com/*', '*://*.googlesyndication.com/*',
  '*://*.googleadexchange.com/*', '*://*.2mdn.net/*', '*://adservice.google.com/*',
  '*://www.google.com/pagead/*', '*://www.youtube.com/pagead/*', '*://*.youtube.com/pagead/*',
  '*://www.youtube.com/api/stats/ads*', '*://*.youtube.com/api/stats/ads*',
  '*://www.youtube.com/api/stats/atr*', '*://www.youtube.com/ptracking*',
  '*://*.youtube.com/ptracking*', '*://www.youtube.com/get_midroll_info*',
  '*://*.youtube.com/get_midroll_info*',
];

app.whenReady().then(async () => {
  const ses = session.fromPartition('persist:ui-check');
  ses.webRequest.onBeforeRequest({ urls: BLOCK }, (details, callback) => callback({ cancel: true }));
  const win = new BrowserWindow({
    show: false, width: 1400, height: 900,
    webPreferences: {
      preload: path.join(__dirname, '..', 'src', 'preload', 'youtube.js'),
      partition: 'persist:ui-check', contextIsolation: true, nodeIntegration: false, sandbox: true,
    },
  });

  const captureDir = path.join(__dirname, '..', 'docs', 'screenshots');
  const capture = process.env.HEXTUBE_CAPTURE
    ? async (name) => {
        try {
          fs.mkdirSync(captureDir, { recursive: true });
          const img = await win.webContents.capturePage();
          fs.writeFileSync(path.join(captureDir, name), img.toPNG());
          console.log('CAPTURED ' + name);
        } catch (e) { console.log('CAPTURE_FAILED ' + name + ' ' + e.message); }
      }
    : async () => {};

  const results = { ok: true, issues: [] };
  const consoleErrors = [];
  win.webContents.on('console-message', (event, level, message) => {
    if (level >= 3 && /insertBefore|NotFoundError|Failed to execute/i.test(message)) {
      consoleErrors.push(message);
    }
  });
  const check = (name, passed, detail) => {
    results[name] = { passed, detail };
    if (!passed) { results.ok = false; results.issues.push(`${name}: ${detail}`); }
  };

  const waitFor = async (script, ready, timeout = 45000) => {
    const deadline = Date.now() + timeout;
    let last = {};
    while (Date.now() < deadline) {
      last = await win.webContents.executeJavaScript(script, true).catch((e) => ({ error: String(e) }));
      if (ready(last)) return last;
      await sleep(2000);
    }
    return last;
  };

  try {
    // 1. Home + sidebar Downloads shortcut
    win.loadURL('https://www.youtube.com/').catch(() => {});
    const home = await waitFor(`(() => {
      const ours = document.querySelector('.ytd-desktop-offline-entry');
      const wl = Array.from(document.querySelectorAll('ytd-guide-entry-renderer')).find(el => /Watch Later/i.test(el.textContent||''));
      const subs = Array.from(document.querySelectorAll('ytd-guide-entry-renderer, ytd-guide-collapsible-section-entry-renderer'))
        .find(el => /^Subscriptions/i.test((el.textContent||'').trim()));
      const beforeSubs = ours && subs && Boolean(ours.compareDocumentPosition(subs) & Node.DOCUMENT_POSITION_FOLLOWING);
      const afterWatchLater = !wl || Boolean(wl.compareDocumentPosition(ours) & Node.DOCUMENT_POSITION_FOLLOWING);
      return { bodyLen: (document.body.innerText||'').length, hasDownloads: Boolean(ours), beforeSubs: Boolean(beforeSubs), afterWatchLater: Boolean(afterWatchLater), signedInGuide: Boolean(wl) };
    })()`, (d) => d.bodyLen > 400 && d.hasDownloads && d.beforeSubs && d.afterWatchLater);
    check('home', home.bodyLen > 400, `bodyLen=${home.bodyLen}`);
    check('sidebarDownloads', home.hasDownloads && home.beforeSubs && home.afterWatchLater, JSON.stringify(home));
    await capture('01-home.png');

    // 2. Search results must be visible
    win.loadURL('https://www.youtube.com/results?search_query=open+source+electron').catch(() => {});
    const search = await waitFor(`(() => {
      const cards = Array.from(document.querySelectorAll('ytd-video-renderer, ytd-compact-video-renderer, yt-lockup-view-model'))
        .filter(el => el.getBoundingClientRect().height > 20);
      return { visibleCards: cards.length, bodyLen: (document.body.innerText||'').length };
    })()`, (d) => d.visibleCards >= 3);
    check('search', search.visibleCards >= 3, JSON.stringify(search));
    await capture('03-search.png');

    // 3. Watch page: compact Download button + playback
    win.loadURL('https://www.youtube.com/watch?v=jNQXAC9IVRw').catch(() => {});
    const watch = await waitFor(`(() => {
      const btns = Array.from(document.querySelectorAll('.ytd-desktop-download-btn'));
      const r = btns[0] && btns[0].getBoundingClientRect();
      const v = document.querySelector('#movie_player video');
      return {
        downloadButtons: btns.length,
        width: r ? Math.round(r.width) : 0,
        height: r ? Math.round(r.height) : 0,
        ready: v ? v.readyState : 0,
        adShowing: Boolean(document.querySelector('#movie_player.ad-showing')),
      };
    })()`, (d) => d.downloadButtons === 1 && d.width > 30 && d.width < 150 && d.ready >= 3 && !d.adShowing);
    check('downloadButton', watch.downloadButtons === 1 && watch.width > 30 && watch.width < 150, JSON.stringify(watch));
    check('playback', watch.ready >= 3 && !watch.adShowing, JSON.stringify(watch));
    await capture('02-watch.png');
  } catch (err) {
    results.ok = false;
    results.issues.push(`exception: ${err.message}`);
  }

  check('noDomErrors', consoleErrors.length === 0, consoleErrors.slice(0, 2).join(' | '));

  if (!results.ok) {
    results.domDump = await win.webContents.executeJavaScript(`(() => ({
      title: document.title,
      url: location.href,
      guide: Array.from(document.querySelectorAll('ytd-guide-entry-renderer, yt-guide-entry-view-model, ytd-guide-downloads-entry-renderer, ytd-guide-collapsible-section-entry-renderer'))
        .slice(0, 40).map(el => ({ tag: el.tagName.toLowerCase(), id: el.id, parent: el.parentElement && el.parentElement.tagName.toLowerCase(), text: (el.textContent||'').trim().replace(/\\s+/g,' ').slice(0,70) })),
      actions: Array.from(document.querySelectorAll('#top-level-buttons-computed, #actions-inner'))
        .map(row => ({ id: row.id, children: Array.from(row.children).map(c => ({ tag: c.tagName.toLowerCase(), label: c.getAttribute('aria-label')||'', text: (c.textContent||'').trim().slice(0,40) })) })),
      bodySnippet: (document.body.innerText||'').slice(0, 600),
    }))()`, true).catch(() => null);
  }

  const out = path.join(os.tmpdir(), 'hextube-ui-check.json');
  fs.writeFileSync(out, JSON.stringify(results, null, 2), 'utf8');
  console.log('UI_CHECK ' + JSON.stringify(results));
  win.destroy();
  setTimeout(() => app.quit(), 500);
});
