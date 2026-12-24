'use strict';

const { app, BrowserWindow } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const { pathToFileURL } = require('node:url');
const { DownloadManager } = require('../src/main/downloads');

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

app.whenReady().then(async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'yt-offline-test-'));
  const result = {};
  try {
    const manager = new DownloadManager({
      binDir: path.join(__dirname, '..', 'bin'),
      historyFile: path.join(root, 'downloads.json'),
      defaultOutputDir: path.join(root, 'device'),
      offlineDir: path.join(root, 'offline'),
    });
    const offlineJob = await manager.start('https://www.youtube.com/watch?v=jNQXAC9IVRw', '480', { offline: true });
    const deviceJob = await manager.start('https://www.youtube.com/watch?v=jNQXAC9IVRw', '480');
    result.jobs = {
      offline: { offline: offlineJob.offline, quality: offlineJob.quality, label: offlineJob.qualityLabel },
      device: { offline: Boolean(deviceJob.offline), quality: deviceJob.quality, label: deviceJob.qualityLabel },
      offlineDir: manager.offlineDir,
      deviceDir: manager.outputDir,
      dirsCreated: fs.existsSync(manager.offlineDir),
    };
    manager.cancel(offlineJob.id);
    manager.cancel(deviceJob.id);
    manager.shutdown();

    const sample = 'C:\\Users\\yashd\\Downloads\\120352.mp4';
    if (fs.existsSync(sample)) {
      const win = new BrowserWindow({
        show: false,
        webPreferences: { webSecurity: false, contextIsolation: true, nodeIntegration: false, sandbox: true },
      });
      await win.loadFile(path.join(__dirname, '..', 'src', 'renderer', 'offline', 'index.html'), {
        query: { file: pathToFileURL(sample).href, title: 'Sample' },
      });
      await sleep(1500);
      result.player = await win.webContents.executeJavaScript(`(() => {
        const v = document.getElementById('player');
        return { src: Boolean(v.src), readyState: v.readyState, title: document.title };
      })()`, true);
      win.destroy();
    }
  } catch (err) {
    result.error = err && err.stack ? err.stack : String(err);
  }
  console.log('OFFLINE_TEST ' + JSON.stringify(result));
  setTimeout(() => app.quit(), 100);
});
