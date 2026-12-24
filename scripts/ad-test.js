'use strict';

const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('node:path');

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

app.whenReady().then(async () => {
  ipcMain.handle('settings:public', () => ({
    adFree: true,
    sponsorBlock: { enabled: false, categories: [] },
    returnDislike: false,
  }));

  const win = new BrowserWindow({
    show: false,
    webPreferences: {
      preload: path.join(__dirname, '..', 'src', 'preload', 'youtube.js'),
      partition: 'persist:ad-test',
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  const errors = [];
  win.webContents.on('console-message', (event, level, message) => {
    if (level >= 2) errors.push(message);
  });

  try {
    const target = process.env.AD_TEST_URL || 'https://www.youtube.com/watch?v=jNQXAC9IVRw';
    await Promise.race([
      win.loadURL(target),
      sleep(20000),
    ]);
    await sleep(2500);

    const samples = [];
    let maxAdShowing = false;
    for (let i = 0; i < 20; i += 1) {
      const sample = await win.webContents.executeJavaScript(`(() => {
        const video = document.querySelector('video');
        return {
          ad: Boolean(document.querySelector('#movie_player.ad-showing')),
          t: video && Number.isFinite(video.currentTime) ? Number(video.currentTime.toFixed(2)) : null,
          d: video && Number.isFinite(video.duration) ? Number(video.duration.toFixed(2)) : null,
          paused: video ? video.paused : null,
        };
      })()`, true).catch(() => null);
      if (sample) {
        samples.push(sample);
        if (sample.ad) maxAdShowing = true;
      }
      await sleep(500);
    }

    const info = await win.webContents.executeJavaScript(`(async () => {
      const state = window.__ytdAdblock || {};
      const parseProbe = JSON.parse('{"adPlacements":[{"ad":"x"}],"playerAds":[{"ad":"x"}],"adSlots":[{"ad":"x"}]}');
      const old = window.ytInitialPlayerResponse;
      window.ytInitialPlayerResponse = { adPlacements: [{ ad: 'x' }], playerAds: [{ ad: 'x' }], adSlots: [{ ad: 'x' }] };
      await new Promise((r) => setTimeout(r, 800));
      const cleaned = window.ytInitialPlayerResponse || {};
      window.ytInitialPlayerResponse = old;
      const video = document.querySelector('video');
      return {
        installed: Boolean(state.installed),
        adFree: window.__ytdAdFree,
        stripped: state.stripped,
        parseProbe: {
          adPlacements: parseProbe.adPlacements.length,
          playerAds: parseProbe.playerAds.length,
          adSlots: parseProbe.adSlots.length,
        },
        cleanerProbe: {
          adPlacements: Array.isArray(cleaned.adPlacements) ? cleaned.adPlacements.length : null,
          playerAds: Array.isArray(cleaned.playerAds) ? cleaned.playerAds.length : null,
          adSlots: Array.isArray(cleaned.adSlots) ? cleaned.adSlots.length : null,
        },
        video: video ? {
          duration: video.duration,
          currentTime: video.currentTime,
          paused: video.paused,
          readyState: video.readyState,
        } : null,
        adShowing: Boolean(document.querySelector('#movie_player.ad-showing')),
        downloadButton: Boolean(document.querySelector('.ytd-desktop-download-btn')),
        actionRow: Boolean(document.querySelector('#top-level-buttons-computed')),
        actionRows: Array.from(document.querySelectorAll('[id*="top-level"]')).map((el) => el.id).slice(0, 8),
        buttonRan: document.documentElement.dataset.ytdDownloadButton || '',
      };
    })()`, true);
    console.log('AD_TEST ' + JSON.stringify({ maxAdShowing, samples, info, errors: errors.slice(0, 10) }));
  } catch (err) {
    console.error('AD_TEST_ERROR', err && err.stack ? err.stack : err);
  } finally {
    setTimeout(() => app.quit(), 300);
  }
});
