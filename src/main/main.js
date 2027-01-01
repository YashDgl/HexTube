'use strict';

const {
  app,
  BaseWindow,
  WebContentsView,
  BrowserWindow,
  ipcMain,
  Menu,
  Tray,
  shell,
  nativeImage,
  nativeTheme,
  dialog,
  session,
  Notification,
  screen,
  globalShortcut,
  clipboard,
  desktopCapturer,
  net,
} = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const crypto = require('node:crypto');
const { fileURLToPath } = require('node:url');
const { pathToFileURL } = require('node:url');
const {
  getConfig,
  setConfig,
  setSetting,
  resetConfig,
  flushConfig,
  exportConfig,
  importConfig,
  isValidSettingPath,
} = require('./config');
const { DownloadManager, QUALITY_LABELS, extractVideoId } = require('./downloads');
const { getSponsorSegments, getDislikes, getDeArrow } = require('./extras');
const { createMiniServer } = require('./mini-server');
const updater = require('./updater');
const {
  beginBrowserSignIn,
  cancelBrowserSignIn,
  forceStopBrowserSignIn,
  isBrowserSignInRunning,
  clearAuthCookies,
} = require('./browser-login');

const APP_ID = 'com.hextube.app';
const APP_NAME = 'HexTube';
const HOME_URL = 'https://www.youtube.com/';
const TOOLBAR_HEIGHT = 48;
const ROOT = path.join(__dirname, '..', '..');
const PRELOAD_DIR = path.join(__dirname, '..', 'preload');
const RENDERER_DIR = path.join(__dirname, '..', 'renderer');
const ASSETS_DIR = path.join(ROOT, 'assets');
const BIN_DIR = app.isPackaged ? path.join(process.resourcesPath, 'bin') : path.join(ROOT, 'bin');
const YTDLP_PINNED_VERSION = '2026.12.12';
const YTDLP_PINNED_SHA256 = '4ecf269cf8d492df9a1e5c8b52658a2b531bb18cb7739045229707fa3d8c76b6';
// Migrate existing signed-in profile, settings and offline downloads from the
// previous "YouTube Desktop" name so renaming never loses user data.
const LEGACY_USERDATA_NAME = 'YouTube Desktop';
const USERDATA_DIR = path.join(app.getPath('appData'), APP_NAME);
const LEGACY_USERDATA_DIR = path.join(app.getPath('appData'), LEGACY_USERDATA_NAME);
const overrideArg = process.argv.find((arg) => arg.startsWith('--user-data-dir='));
if (overrideArg) {
  app.setPath('userData', path.resolve(overrideArg.slice('--user-data-dir='.length)));
} else {
  if (!fs.existsSync(USERDATA_DIR) && fs.existsSync(LEGACY_USERDATA_DIR)) {
    try {
      fs.cpSync(LEGACY_USERDATA_DIR, USERDATA_DIR, { recursive: true });
    } catch (err) {
      console.warn('[hextube] Could not migrate old profile:', err.message);
    }
  }
  app.setPath('userData', USERDATA_DIR);
}

const IS_DEV = process.argv.includes('--dev');
const SMOKE_TEST = process.argv.includes('--smoke-test');
const SCREENSHOT = process.argv.includes('--screenshot');
const MINI_TEST = process.argv.includes('--mini-test');
const LOGIN_TEST = process.argv.includes('--login-test');
const CHROME_UA = `Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${process.versions.chrome} Safari/537.36`;
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/* -------------------------------------------------------------------------- */
/* Global error handlers — prevent Electron from silently dying               */
/* -------------------------------------------------------------------------- */

let crashExit = false;

function logFatal(label, err) {
  if (label === 'uncaughtException') crashExit = true;
  const stack = err && err.stack ? err.stack : String(err);
  console.error(`[fatal] ${label}:`, stack);
  try {
    const logPath = path.join(app.getPath('userData'), 'hextube-crash.log');
    fs.appendFileSync(logPath,
      `[${new Date().toISOString()}] [fatal] ${label}\n${stack}\n\n`, 'utf8');
  } catch {}
}

process.on('uncaughtException', (err) => {
  logFatal('uncaughtException', err);
  try {
    if (!isQuitting) {
      dialog.showErrorBox('HexTube crashed', String(err && err.message ? err.message : err));
    }
  } catch {}
  try { app.quit(); } catch { process.exit(1); }
});

process.on('unhandledRejection', (reason) => {
  logFatal('unhandledRejection', reason);
});

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  bootstrap();
}

let config = null;
let mainWindow = null;
let toolbarView = null;
let contentView = null;
let downloadsWindow = null;
let settingsWindow = null;
let miniWindow = null;
let offlineWindow = null;
let miniInfo = null;
let tray = null;
let miniServer = null;
let downloadManager = null;
let isQuitting = false;
let splashActive = true;
let splashHold = SCREENSHOT;
let splashDone = false;
let splashStartedAt = 0;
let splashMinTimer = null;
let isPlaying = false;
let htmlFullscreen = false;
let restoreFullscreenAfterVideo = false;
let windowSaveTimer = null;
let showingError = false;
let lastFailedUrl = '';
let toolbarReady = false;
let toolbarExpanded = false;
let lastActiveCount = -1;
let updateInfo = null;

function bootstrap() {
  app.setName(APP_NAME);
  app.setAppUserModelId(APP_ID);
  app.userAgentFallback = CHROME_UA;
  app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
  app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion');

  app.on('second-instance', () => {
    if (!mainWindow) return;
    if (mainWindow.isMinimized()) mainWindow.restore();
    if (!mainWindow.isVisible()) mainWindow.show();
    mainWindow.focus();
  });

  app.whenReady().then(onReady).catch((err) => {
    console.error('[main] Fatal startup error:', err);
    dialog.showErrorBox('HexTube could not start', String(err && err.stack ? err.stack : err));
    app.quit();
  });

  app.on('window-all-closed', () => {
    if (!config || !config.minimizeToTray) app.quit();
  });

  app.on('before-quit', () => {
    isQuitting = true;
    if (!crashExit && !SMOKE_TEST && !SCREENSHOT && !MINI_TEST && !LOGIN_TEST) {
      try {
        fs.writeFileSync(path.join(app.getPath('userData'), 'intentional-exit.flag'), String(Date.now()), 'utf8');
      } catch {}
    }
    cancelBrowserSignIn('quit');
    forceStopBrowserSignIn();
    flushConfig();
    if (downloadManager) downloadManager.shutdown();
    globalShortcut.unregisterAll();
  });

  app.on('will-quit', () => {
    if (tray) {
      tray.destroy();
      tray = null;
    }
    if (miniServer) {
      miniServer.close().catch(() => {});
      miniServer = null;
    }
  });
}

async function onReady() {
  config = getConfig();
  nativeTheme.themeSource = 'dark';
  Menu.setApplicationMenu(null);
  setupIpc();
  setupSession();
  createDownloadManager();
  setTimeout(() => ensureYtdlpUpToDate(), 3000);
  createMainWindow();
  createTray();
  applyAllSettings({ initial: true });
  applyLoginItem();
  setTimeout(() => runUpdateCheck(false), 8000);
  setInterval(() => runUpdateCheck(false, true), 6 * 60 * 60 * 1000);

  if (SMOKE_TEST) scheduleSmokeTest();
  if (SCREENSHOT) scheduleScreenshots();
  if (MINI_TEST) scheduleMiniTest();
  if (LOGIN_TEST) scheduleLoginTest();
}

/* -------------------------------------------------------------------------- */
/* Windows and views                                                          */
/* -------------------------------------------------------------------------- */

function createMainWindow() {
  const initial = getInitialBounds();
  const options = {
    width: initial.width,
    height: initial.height,
    minWidth: 420,
    minHeight: 600,
    show: false,
    backgroundColor: '#0f0f0f',
    title: 'YouTube',
    icon: path.join(ASSETS_DIR, 'icon.png'),
    titleBarStyle: 'hidden',
    titleBarOverlay: {
      color: '#0f0f0f',
      symbolColor: '#f1f1f1',
      height: TOOLBAR_HEIGHT,
    },
    roundedCorners: true,
    autoHideMenuBar: true,
  };
  if (initial.x != null && initial.y != null) {
    options.x = initial.x;
    options.y = initial.y;
  } else {
    options.center = true;
  }

  mainWindow = new BaseWindow(options);
  mainWindow.menuBarVisible = false;
  mainWindow.setTitle('YouTube');

  contentView = new WebContentsView({
    webPreferences: {
      preload: path.join(PRELOAD_DIR, 'youtube.js'),
      partition: 'persist:youtube',
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: false,
      autoplayPolicy: 'no-user-gesture-required',
      spellcheck: true,
    },
  });
  contentView.setBackgroundColor('#0f0f0f');
  mainWindow.contentView.addChildView(contentView);

  toolbarView = new WebContentsView({
    webPreferences: {
      preload: path.join(PRELOAD_DIR, 'shell.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: false,
    },
  });
  toolbarView.setBackgroundColor('#0f0f0f');
  mainWindow.contentView.addChildView(toolbarView);

  layoutViews();
  wireWindowEvents();
  wireContentView();
  wireToolbarView();

  toolbarView.webContents.loadFile(path.join(RENDERER_DIR, 'shell', 'index.html'));
  contentView.webContents.loadURL(HOME_URL).catch(() => {});
  toolbarView.webContents.on('did-fail-load', () => {
    if (mainWindow && !mainWindow.isVisible()) mainWindow.show();
  });

  setTimeout(() => {
    if (mainWindow && !mainWindow.isVisible()) mainWindow.show();
  }, 5000);

  splashStartedAt = Date.now();
  setTimeout(() => {
    if (!splashDone) endSplash(true);
  }, 5500);
}

function wireWindowEvents() {
  mainWindow.on('resize', () => {
    layoutViews();
    scheduleWindowSave();
  });
  mainWindow.on('move', scheduleWindowSave);
  mainWindow.on('maximize', () => {
    scheduleWindowSave();
    sendState();
  });
  mainWindow.on('unmaximize', () => {
    scheduleWindowSave();
    sendState();
  });
  mainWindow.on('enter-full-screen', () => {
    layoutViews();
    sendState();
  });
  mainWindow.on('leave-full-screen', () => {
    layoutViews();
    sendState();
  });
  mainWindow.on('always-on-top-changed', () => {
    sendState();
    updateTrayMenu();
  });
  mainWindow.on('app-command', (event, command) => {
    if (command === 'browser-backward') goBack();
    else if (command === 'browser-forward') goForward();
  });
  mainWindow.on('close', (event) => {
    if (!isQuitting && config.minimizeToTray) {
      event.preventDefault();
      mainWindow.hide();
      return;
    }
    flushConfig();
  });
  mainWindow.on('closed', () => {
    if (toolbarView && !toolbarView.webContents.isDestroyed()) toolbarView.webContents.close();
    if (contentView && !contentView.webContents.isDestroyed()) contentView.webContents.close();
    toolbarView = null;
    contentView = null;
    if (downloadsWindow && !downloadsWindow.isDestroyed()) downloadsWindow.close();
    if (settingsWindow && !settingsWindow.isDestroyed()) settingsWindow.close();
    if (miniWindow && !miniWindow.isDestroyed()) miniWindow.close();
    if (offlineWindow && !offlineWindow.isDestroyed()) offlineWindow.close();
    mainWindow = null;
  });
}

function wireToolbarView() {
  toolbarView.webContents.on('did-finish-load', () => {
    toolbarReady = true;
    if (splashDone) toolbarView.webContents.send('splash:done');
    if (mainWindow && !mainWindow.isVisible()) {
      mainWindow.show();
      if (config.window.maximized && !SCREENSHOT) mainWindow.maximize();
    }
    toolbarView.webContents.send('state', getAppState());
  });
  toolbarView.webContents.on('before-input-event', handleBeforeInput);
  toolbarView.webContents.on('context-menu', (event) => event.preventDefault());
}

function wireContentView() {
  const wc = contentView.webContents;

  wc.on('dom-ready', () => {
    if (!splashDone) {
      setTimeout(() => endSplash(), 350);
    }
  });
  wc.on('did-finish-load', () => {
    if (!splashDone) endSplash();
    if (!net.isOnline() && /^https?:\/\//i.test(wc.getURL())) {
      showOfflineLibrary();
      return;
    }
    sendState();
  });
  wc.on('did-start-loading', () => {
    sendState();
  });
  wc.on('did-stop-loading', () => {
    sendState();
  });
  wc.on('did-start-navigation', (event, url, isInPlace, isMainFrame) => {
    if (isMainFrame && /^https?:/i.test(url)) showingError = false;
  });
  wc.on('did-navigate', () => {
    sendState();
    updateWindowTitle();
  });
  wc.on('did-navigate-in-page', () => {
    sendState();
    updateWindowTitle();
  });
  wc.on('page-title-updated', () => {
    updateWindowTitle();
    sendState();
  });
  wc.on('did-fail-load', (event, errorCode, errorDescription, validatedURL, isMainFrame) => {
    if (!isMainFrame) return;
    if (errorCode === -3) return;
    if (!validatedURL || validatedURL.startsWith('file:')) return;
    if (errorCode === -105 || !net.isOnline()) {
      showOfflineLibrary();
      return;
    }
    showErrorPage(errorCode, errorDescription);
  });
  wc.on('render-process-gone', (event, details) => {
    if (isQuitting) return;
    showErrorPage(-1, `The YouTube renderer stopped (${details.reason}).`);
  });
  wc.on('unresponsive', () => {
    toast('YouTube is not responding. Reloading may help.', 'error', {
      label: 'Reload',
      action: 'reload',
    });
  });
  wc.on('media-started-playing', () => {
    isPlaying = true;
    updateTrayMenu();
  });
  wc.on('media-paused', () => {
    isPlaying = false;
    updateTrayMenu();
  });
  wc.on('enter-html-full-screen', () => {
    htmlFullscreen = true;
    restoreFullscreenAfterVideo = mainWindow ? mainWindow.isFullScreen() : false;
    if (mainWindow) mainWindow.setFullScreen(true);
    layoutViews();
  });
  wc.on('leave-html-full-screen', () => {
    htmlFullscreen = false;
    if (mainWindow && !restoreFullscreenAfterVideo) mainWindow.setFullScreen(false);
    layoutViews();
  });
  wc.on('before-input-event', handleBeforeInput);
  wc.on('context-menu', showContentContextMenu);
  wc.on('did-create-window', (child) => {
    if (child.setMenuBarVisibility) child.setMenuBarVisibility(false);
    child.webContents.on('did-navigate', (event, url) => {
      if (url.startsWith('https://www.youtube.com') || url.startsWith('https://m.youtube.com')) {
        setTimeout(() => {
          if (contentView && !contentView.webContents.isDestroyed()) contentView.webContents.reload();
          if (!child.isDestroyed()) child.close();
        }, 900);
      }
    });
  });

  wc.setWindowOpenHandler(({ url }) => {
    if (isGoogleLogoutUrl(url)) {
      signOutOfYouTube();
      return { action: 'deny' };
    }
    if (isGoogleAuthUrl(url)) {
      startBrowserSignIn(url);
      return { action: 'deny' };
    }
    if (isYouTubeUrl(url)) {
      if (contentView && !contentView.webContents.isDestroyed()) {
        contentView.webContents.loadURL(url).catch(() => {});
      }
      return { action: 'deny' };
    }
    openExternal(url);
    return { action: 'deny' };
  });

  wc.on('will-navigate', (event, url) => {
    if (isGoogleLogoutUrl(url)) {
      event.preventDefault();
      signOutOfYouTube();
      return;
    }
    if (isGoogleAuthUrl(url)) {
      event.preventDefault();
      startBrowserSignIn(url);
      return;
    }
    if (isAllowedNavigation(url) || isInternalFile(url)) return;
    event.preventDefault();
    openExternal(url);
  });
}

function layoutViews() {
  if (!mainWindow || !toolbarView || !contentView) return;
  if (mainWindow.isDestroyed()) return;
  const { width, height } = mainWindow.getContentBounds();
  if (!width || !height) return;

  if (splashActive) {
    toolbarView.setVisible(true);
    toolbarView.setBounds({ x: 0, y: 0, width, height });
    contentView.setVisible(true);
    contentView.setBounds({ x: 0, y: 0, width, height });
    return;
  }

  if (mainWindow.isFullScreen()) {
    toolbarView.setVisible(false);
    contentView.setVisible(true);
    contentView.setBounds({ x: 0, y: 0, width, height });
    contentView.webContents.focus();
    return;
  }

  if (toolbarExpanded && width >= 760) {
    setToolbarExpanded(false);
  }

  const toolbarHeight = toolbarExpanded ? TOOLBAR_HEIGHT + 48 : TOOLBAR_HEIGHT;
  toolbarView.setVisible(true);
  toolbarView.setBounds({ x: 0, y: 0, width, height: toolbarHeight });
  contentView.setVisible(true);
  contentView.setBounds({
    x: 0,
    y: toolbarHeight,
    width,
    height: Math.max(0, height - toolbarHeight),
  });
}

function setToolbarExpanded(expanded) {
  const next = Boolean(expanded);
  if (toolbarExpanded === next) {
    if (toolbarView && !toolbarView.webContents.isDestroyed()) {
      toolbarView.webContents.send('search:expanded', next);
    }
    return;
  }
  toolbarExpanded = next;
  layoutViews();
  if (toolbarView && !toolbarView.webContents.isDestroyed()) {
    toolbarView.webContents.send('search:expanded', next);
  }
}

function endSplash(force = false) {
  if (splashDone || !mainWindow) return;
  // The screenshot harness captures the splash before forcing it away.
  if (SCREENSHOT && !force) return;
  // Keep the splash visible long enough to enjoy the intro animation, but
  // never let it delay YouTube on a slow cold start.
  const SPLASH_MIN = 2800;
  const elapsed = Date.now() - splashStartedAt;
  if (!force && elapsed < SPLASH_MIN) {
    if (!splashMinTimer) {
      splashMinTimer = setTimeout(() => {
        splashMinTimer = null;
        endSplash();
      }, SPLASH_MIN - elapsed);
    }
    return;
  }
  if (splashHold && !force) {
    splashHold = false;
    setTimeout(() => endSplash(true), 5000);
    return;
  }
  splashDone = true;
  if (toolbarView && !toolbarView.webContents.isDestroyed()) {
    toolbarView.webContents.send('splash:done');
  }
  setTimeout(() => {
    splashActive = false;
    layoutViews();
    if (mainWindow) {
      mainWindow.show();
      sendState();
    }
  }, 60);

  if (config.firstRun && !SCREENSHOT && !SMOKE_TEST) {
    setTimeout(() => {
      toast('Welcome! Ctrl+D downloads a video. Ctrl+Shift+P opens the mini player.', 'info');
      config = setConfig({ firstRun: false });
    }, 1600);
  }
}

function getInitialBounds() {
  if (SCREENSHOT) return { width: 1440, height: 900, x: null, y: null };
  const saved = config.window;
  const displays = screen.getAllDisplays();
  const width = Math.max(420, Math.min(saved.width || 1400, 8000));
  const height = Math.max(600, Math.min(saved.height || 900, 8000));

  if (saved.x != null && saved.y != null) {
    const visible = displays.some((display) => {
      const b = display.workArea;
      const overlapX = Math.min(saved.x + width, b.x + b.width) - Math.max(saved.x, b.x);
      const overlapY = Math.min(saved.y + height, b.y + b.height) - Math.max(saved.y, b.y);
      return overlapX > 120 && overlapY > 80;
    });
    if (visible) {
      const display = screen.getDisplayMatching({ x: saved.x, y: saved.y, width, height });
      const b = display.workArea;
      return {
        width: Math.min(width, b.width - 20),
        height: Math.min(height, b.height - 20),
        x: Math.max(b.x, Math.min(saved.x, b.x + b.width - 160)),
        y: Math.max(b.y, Math.min(saved.y, b.y + b.height - 120)),
      };
    }
  }
  return {
    width: Math.min(width, 1600, Math.max(420, screen.getPrimaryDisplay().workArea.width - 24)),
    height: Math.min(height, 1000, Math.max(600, screen.getPrimaryDisplay().workArea.height - 24)),
    x: null,
    y: null,
  };
}

function scheduleWindowSave() {
  if (windowSaveTimer) clearTimeout(windowSaveTimer);
  windowSaveTimer = setTimeout(() => {
    windowSaveTimer = null;
    if (!mainWindow || mainWindow.isDestroyed() || mainWindow.isMinimized()) return;
    const maximized = mainWindow.isMaximized();
    const bounds = maximized ? mainWindow.getNormalBounds() : mainWindow.getBounds();
    config = setConfig({
      window: {
        x: bounds.x,
        y: bounds.y,
        width: bounds.width,
        height: bounds.height,
        maximized,
      },
    });
  }, 450);
}

function updateWindowTitle() {
  if (!mainWindow || !contentView || contentView.webContents.isDestroyed()) return;
  let title = contentView.webContents.getTitle() || '';
  title = title.replace(/\s+-\s+YouTube$/i, '').trim();
  mainWindow.setTitle(title && title !== 'YouTube' ? `${title} - YouTube` : 'YouTube');
}

function getAppState() {
  const wc = contentView && !contentView.webContents.isDestroyed() ? contentView.webContents : null;
  const url = wc ? wc.getURL() : '';
  let canGoBack = false;
  let canGoForward = false;
  let loading = false;
  let title = '';
  if (wc) {
    try {
      canGoBack = wc.navigationHistory.canGoBack();
      canGoForward = wc.navigationHistory.canGoForward();
      loading = wc.isLoading();
      title = wc.getTitle();
    } catch {}
  }
  const activeDownloads = downloadManager
    ? downloadManager.list().filter((job) => ['preparing', 'queued', 'downloading', 'processing'].includes(job.status)).length
    : 0;
  return {
    canGoBack,
    canGoForward,
    loading,
    url,
    title,
    isVideo: Boolean(extractVideoId(url)),
    alwaysOnTop: Boolean(config && config.alwaysOnTop),
    maximized: mainWindow ? mainWindow.isMaximized() : false,
    fullscreen: mainWindow ? mainWindow.isFullScreen() : false,
    splash: splashActive,
    playing: isPlaying,
    activeDownloads,
  };
}

function sendState() {
  if (!toolbarView || toolbarView.webContents.isDestroyed()) return;
  toolbarView.webContents.send('state', getAppState());
}

/* -------------------------------------------------------------------------- */
/* Navigation                                                                 */
/* -------------------------------------------------------------------------- */

function goBack() {
  if (!contentView) return;
  const wc = contentView.webContents;
  try {
    if (wc.navigationHistory.canGoBack()) wc.navigationHistory.goBack();
  } catch {}
}

function goForward() {
  if (!contentView) return;
  const wc = contentView.webContents;
  try {
    if (wc.navigationHistory.canGoForward()) wc.navigationHistory.goForward();
  } catch {}
}

function reloadPage() {
  if (!contentView) return;
  const wc = contentView.webContents;
  if (showingError) {
    const target = lastFailedUrl || HOME_URL;
    showingError = false;
    wc.loadURL(target).catch(() => {});
    return;
  }
  if (wc.isLoading()) wc.stop();
  else wc.reload();
}

function goHome() {
  if (!contentView) return;
  showingError = false;
  lastFailedUrl = '';
  contentView.webContents.loadURL(HOME_URL).catch(() => {});
}

function showErrorPage(code, description) {
  if (showingError || !contentView || contentView.webContents.isDestroyed()) return;
  showingError = true;
  endSplash(true);
  try { lastFailedUrl = contentView.webContents.getURL() || ''; } catch { lastFailedUrl = ''; }
  if (!/^https?:\/\//.test(lastFailedUrl)) lastFailedUrl = '';
  const file = path.join(RENDERER_DIR, 'error.html');
  contentView.webContents.loadFile(file, {
    query: {
      code: String(code || ''),
      description: String(description || ''),
    },
  }).catch(() => {});
  sendState();
}

function isInternalFile(url) {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'file:') return false;
    const full = fileURLToPath(parsed);
    return full === RENDERER_DIR || full.startsWith(RENDERER_DIR + path.sep);
  } catch {
    return false;
  }
}

function showOfflineLibrary() {
  if (!contentView || contentView.webContents.isDestroyed()) return;
  showingError = false;
  if (isInternalFile(contentView.webContents.getURL())
    && contentView.webContents.getURL().includes('library/index.html')) {
    sendState();
    return;
  }
  contentView.webContents.loadFile(path.join(RENDERER_DIR, 'library', 'index.html')).catch(() => {});
  sendState();
}

function isAllowedNavigation(url) {
  try {
    const u = new URL(url);
    if (!['http:', 'https:'].includes(u.protocol)) return false;
    const host = u.hostname.toLowerCase();
    return (
      host === 'youtube.com' ||
      host.endsWith('.youtube.com') ||
      host === 'youtu.be' ||
      host === 'google.com' ||
      host.endsWith('.google.com') ||
      host.endsWith('.gstatic.com') ||
      host.endsWith('.googleusercontent.com') ||
      host.endsWith('.ytimg.com') ||
      host.endsWith('.ggpht.com')
    );
  } catch {
    return false;
  }
}

function isYouTubeUrl(url) {
  try {
    const host = new URL(url).hostname.toLowerCase();
    return host === 'youtube.com' || host.endsWith('.youtube.com') || host === 'youtu.be';
  } catch {
    return false;
  }
}

function isGoogleAuthUrl(url) {
  try {
    const host = new URL(url).hostname.toLowerCase();
    return host === 'accounts.google.com' || host === 'accounts.youtube.com' || host.endsWith('.accounts.google.com');
  } catch {
    return false;
  }
}

function normalizeExternalUrl(url) {
  try {
    const u = new URL(url);
    if (u.hostname.endsWith('youtube.com') && u.pathname === '/redirect') {
      const target = u.searchParams.get('q');
      if (target) return target;
    }
  } catch {}
  return url;
}

function openExternal(url) {
  try {
    const target = normalizeExternalUrl(url);
    const parsed = new URL(target);
    if (!['http:', 'https:'].includes(parsed.protocol)) return;
    shell.openExternal(target).catch(() => {});
  } catch {}
}

/* -------------------------------------------------------------------------- */
/* Google sign-in                                                             */
/* -------------------------------------------------------------------------- */

function isGoogleLogoutUrl(url) {
  try {
    const u = new URL(url);
    const host = u.hostname.toLowerCase();
    const pathname = u.pathname.toLowerCase();
    if (host === 'accounts.google.com' || host === 'accounts.youtube.com') {
      return /logout|signout/.test(pathname);
    }
    if (host === 'youtube.com' || host === 'www.youtube.com' || host === 'm.youtube.com') {
      return pathname === '/logout'
        || pathname === '/signout'
        || pathname.startsWith('/logout/')
        || pathname.startsWith('/signout/');
    }
    return false;
  } catch {
    return false;
  }
}

async function sessionLooksSignedIn() {
  try {
    const cookies = await session.fromPartition('persist:youtube').cookies.get({ domain: 'youtube.com' });
    const names = new Set(cookies.map((cookie) => cookie.name));
    return names.has('LOGIN_INFO')
      && (names.has('SAPISID') || names.has('__Secure-1PAPISID') || names.has('__Secure-3PAPISID'));
  } catch {
    return false;
  }
}

function startBrowserSignIn(rawUrl) {
  if (!mainWindow || isQuitting) return;
  if (isBrowserSignInRunning()) {
    toast('Finish signing in in the browser window that is already open.', 'info');
    return;
  }

  const authUrl = rawUrl
    || 'https://accounts.google.com/ServiceLogin?service=youtube&continue=https%3A%2F%2Fwww.youtube.com%2F';

  toast('Opening a secure browser window for Google sign-in...', 'info');
  try {
    if (Notification.isSupported()) {
      new Notification({
        title: 'Sign in to YouTube',
        body: 'Complete sign-in in the browser window. HexTube will update automatically.',
        icon: path.join(ASSETS_DIR, 'icon.png'),
        silent: true,
      }).show();
    }
  } catch {}

  beginBrowserSignIn(authUrl, session.fromPartition('persist:youtube'))
    .then(async (result) => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.show();
        mainWindow.focus();
      }
      if (result.ok) {
        youtubeCookieCache = { at: 0, file: '' };
        await completeBrowserSignIn();
        return;
      }
      if (result.cancelled) {
        if (result.reason === 'timeout') {
          toast('Sign-in timed out. Click Try again when you are ready.', 'info', {
            label: 'Try again',
            action: 'sign-in',
          });
        } else {
          toast('Sign-in was cancelled. Click Try again when you are ready.', 'info', {
            label: 'Try again',
            action: 'sign-in',
          });
        }
        return;
      }
      toast(`Sign-in failed: ${result.error}`, 'error', {
        label: 'Try again',
        action: 'sign-in',
      });
    })
    .catch((err) => {
      toast(`Sign-in failed: ${err && err.message ? err.message : err}`, 'error');
    });
}

async function completeBrowserSignIn() {
  if (!contentView || contentView.webContents.isDestroyed()) return;
  const wc = contentView.webContents;

  let target = HOME_URL;
  try {
    const current = new URL(wc.getURL());
    if (current.protocol === 'https:'
      && (current.hostname === 'www.youtube.com' || current.hostname === 'm.youtube.com')) {
      target = current.toString();
    }
  } catch {}

  showingError = false;
  let loaded = false;
  try {
    loaded = await Promise.race([
      wc.loadURL(target).then(() => true).catch(() => false),
      delay(25000).then(() => false),
    ]);
  } catch {}

  if (!loaded) {
    toast('Signed in, but YouTube did not finish reloading. Press Ctrl+R to refresh.', 'info', {
      label: 'Reload',
      action: 'reload',
    });
    return;
  }

  if (await waitForYouTubeLogin(wc, 12000)) {
    toast('Signed in to YouTube.', 'success');
  } else {
    toast('The Google session was copied, but YouTube still shows signed out. Reload once; if it persists, Google is blocking the embedded app.', 'error', {
      label: 'Reload',
      action: 'reload',
    });
  }
}

async function waitForYouTubeLogin(wc, timeout = 12000) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    if (!wc || wc.isDestroyed()) return false;
    try {
      const loggedIn = await wc.executeJavaScript(
        "(() => { try { return window.ytcfg && typeof window.ytcfg.get === 'function' ? window.ytcfg.get('LOGGED_IN') : null; } catch (err) { return null; } })()",
        true
      );
      if (loggedIn === true) return true;
    } catch {}
    await delay(500);
  }
  return false;
}

async function signOutOfYouTube() {
  if (isBrowserSignInRunning()) cancelBrowserSignIn('sign-out');
  const ses = session.fromPartition('persist:youtube');
  await clearAuthCookies(ses);
  youtubeCookieCache = { at: 0, file: '' };
  try {
    await ses.cookies.flushStore();
    await ses.clearAuthCache();
  } catch {}

  toast('Signed out of YouTube.', 'info');
  if (contentView && !contentView.webContents.isDestroyed()) {
    showingError = false;
    contentView.webContents.loadURL(HOME_URL).catch(() => {});
  }
}

/* -------------------------------------------------------------------------- */
/* Keyboard shortcuts and menus                                               */
/* -------------------------------------------------------------------------- */

function handleBeforeInput(event, input) {
  if (input.type !== 'keyDown') return;
  const key = String(input.key || '').toLowerCase();
  const mod = input.control || input.meta;
  const shift = input.shift;
  let handled = true;

  if (mod && !shift && key === 'd') {
    showDownloadMenu();
  } else if (mod && shift && key === 'd') {
    openDownloadsWindow();
  } else if (mod && !shift && key === ',') {
    openSettingsWindow();
  } else if (mod && shift && key === 'p') {
    openMiniPlayer();
  } else if (mod && shift && key === 't') {
    toggleAlwaysOnTop();
  } else if (mod && shift && key === 'o') {
    openCurrentInBrowser();
  } else if (mod && !shift && (key === 'k' || key === 'l')) {
    if (contentView && !contentView.webContents.isDestroyed()) {
      contentView.webContents.executeJavaScript(
        '(() => { const s = document.querySelector("#search-input, ytd-masthead input[aria-label], input[placeholder*=\\"Search\\"]"); if (s) { s.focus(); s.select(); } })()'
      ).catch(() => {});
    }
  } else if (mod && !shift && key === 'r') {
    reloadPage();
  } else if (key === 'f5') {
    reloadPage();
  } else if (key === 'f11') {
    if (mainWindow) mainWindow.setFullScreen(!mainWindow.isFullScreen());
  } else if (key === 'f12' || (mod && shift && key === 'i')) {
    contentView?.webContents.toggleDevTools();
  } else if (mod && (key === '=' || key === '+')) {
    setZoomSetting((config?.zoom || 1) + 0.1);
  } else if (mod && key === '-') {
    setZoomSetting((config?.zoom || 1) - 0.1);
  } else if (mod && key === '0') {
    setZoomSetting(1);
  } else if (input.alt && (key === 'left' || key === 'arrowleft')) {
    goBack();
  } else if (input.alt && (key === 'right' || key === 'arrowright')) {
    goForward();
  } else if (input.alt && (key === 'home' || key === 'arrowhome')) {
    goHome();
  } else if (key === 'escape' && toolbarExpanded) {
    setToolbarExpanded(false);
  } else if (key === 'escape' && mainWindow?.isFullScreen() && !htmlFullscreen) {
    mainWindow.setFullScreen(false);
  } else {
    handled = false;
  }

  if (handled) event.preventDefault();
}

function showContentContextMenu(event, params) {
  if (!contentView || contentView.webContents.isDestroyed()) return;
  const wc = contentView.webContents;
  const template = [];
  const linkURL = params.linkURL || '';

  if (linkURL) {
    template.push({
      label: isYouTubeUrl(linkURL) ? 'Open link' : 'Open link in browser',
      click: () => {
        if (isYouTubeUrl(linkURL)) wc.loadURL(linkURL).catch(() => {});
        else openExternal(linkURL);
      },
    });
    template.push({
      label: 'Open link in browser',
      click: () => openExternal(linkURL),
    });
    template.push({
      label: 'Copy link address',
      click: () => clipboard.writeText(normalizeExternalUrl(linkURL)),
    });
    template.push({ type: 'separator' });
  }

  if (params.selectionText && params.selectionText.trim()) {
    template.push({ label: 'Copy', click: () => wc.copy() });
  }

  if (params.isEditable) {
    if (template.length) template.push({ type: 'separator' });
    template.push(
      { label: 'Undo', click: () => wc.undo() },
      { label: 'Redo', click: () => wc.redo() },
      { type: 'separator' },
      { label: 'Cut', click: () => wc.cut() },
      { label: 'Copy', click: () => wc.copy() },
      { label: 'Paste', click: () => wc.paste() },
      { label: 'Select all', click: () => wc.selectAll() }
    );
  }

  if (params.mediaType === 'image' && params.srcURL) {
    if (template.length) template.push({ type: 'separator' });
    template.push(
      { label: 'Save image to Downloads', click: () => wc.downloadURL(params.srcURL) },
      { label: 'Copy image address', click: () => clipboard.writeText(params.srcURL) }
    );
  }

  const currentURL = wc.getURL();
  if (extractVideoId(currentURL)) {
    if (template.length) template.push({ type: 'separator' });
    template.push(
      { label: 'Download this video…', click: showDownloadMenu },
      { label: 'Play in mini player', click: () => openMiniPlayer() }
    );
  }

  if (template.length) template.push({ type: 'separator' });
  template.push(
    {
      label: 'Back',
      enabled: safeNav(wc, 'canGoBack'),
      click: goBack,
    },
    {
      label: 'Forward',
      enabled: safeNav(wc, 'canGoForward'),
      click: goForward,
    },
    { label: 'Reload', click: reloadPage },
    { type: 'separator' },
    { label: 'Copy page URL', click: () => clipboard.writeText(currentURL) },
    { label: 'Open current page in browser', click: openCurrentInBrowser }
  );
  if (IS_DEV) {
    template.push({ type: 'separator' });
    template.push({
      label: 'Inspect element',
      click: () => wc.inspectElement(params.x, params.y),
    });
  }

  Menu.buildFromTemplate(template).popup({ window: mainWindow });
}

function safeNav(wc, method) {
  try {
    return Boolean(wc.navigationHistory[method]());
  } catch {
    return false;
  }
}

async function showAppMenu() {
  if (!mainWindow) return;
  const signedIn = await sessionLooksSignedIn();
  if (!mainWindow || mainWindow.isDestroyed()) return;
  const template = [
    { label: 'Downloads', accelerator: 'Ctrl+Shift+D', click: openDownloadsWindow },
    { label: 'Offline library', click: showOfflineLibrary },
    { label: 'Mini player', accelerator: 'Ctrl+Shift+P', click: openMiniPlayer },
    { label: 'Settings', accelerator: 'Ctrl+,', click: openSettingsWindow },
    { label: 'Check for updates…', click: () => runUpdateCheck(true) },
    { type: 'separator' },
    {
      label: signedIn ? 'Switch YouTube account...' : 'Sign in to YouTube...',
      click: () => startBrowserSignIn(),
    },
    {
      label: 'Sign out of YouTube',
      enabled: signedIn,
      click: () => signOutOfYouTube(),
    },
    { type: 'separator' },
    {
      label: 'Always on top',
      type: 'checkbox',
      checked: Boolean(config.alwaysOnTop),
      click: (item) => setAlwaysOnTop(item.checked),
    },
    {
      label: 'Compact window (phone size)',
      click: () => setWindowPreset(480, 860),
    },
    {
      label: 'Desktop window',
      click: () => setWindowPreset(1440, 900),
    },
    { type: 'separator' },
    {
      label: 'Zoom',
      submenu: [
        { label: 'Zoom in', accelerator: 'Ctrl+=', click: () => setZoomSetting((config.zoom || 1) + 0.1) },
        { label: 'Zoom out', accelerator: 'Ctrl+-', click: () => setZoomSetting((config.zoom || 1) - 0.1) },
        { label: 'Reset zoom', accelerator: 'Ctrl+0', click: () => setZoomSetting(1) },
      ],
    },
    { label: 'Open current page in browser', click: openCurrentInBrowser },
    { label: 'Reload', accelerator: 'Ctrl+R', click: reloadPage },
    { type: 'separator' },
    { label: 'About HexTube', click: showAbout },
    { label: 'Quit', accelerator: 'Alt+F4', click: quitApp },
  ];
  Menu.buildFromTemplate(template).popup({ window: mainWindow });
}

let downloadMenuTargetId = null;

function showDownloadMenuForId(videoId) {
  if (!/^[A-Za-z0-9_-]{11}$/.test(String(videoId || ''))) {
    showDownloadMenu();
    return;
  }
  downloadMenuTargetId = String(videoId);
  showDownloadMenu();
}

function showDownloadMenu() {
  if (!mainWindow) return;
  const url = downloadMenuTargetId
    ? `https://www.youtube.com/watch?v=${downloadMenuTargetId}`
    : (contentView?.webContents.getURL() || '');
  if (!extractVideoId(url)) {
    toast('Open a YouTube video first, then press Download.', 'info');
    return;
  }
  const qualities = ['best', '2160', '1440', '1080', '720', '480', 'audio'];
  const appItems = [
    { label: 'Save inside the app (private offline library)', enabled: false },
  ];
  for (const quality of qualities) {
    appItems.push({
      label: `   ${QUALITY_LABELS[quality]}${quality === config.downloads.quality ? '   (default)' : ''}`,
      click: () => startDownload(quality, true, downloadMenuTargetId),
    });
  }
  const items = [
    ...appItems,
    { type: 'separator' },
    { label: 'Save to this device (files in Downloads)', enabled: false },
  ];
  for (const quality of qualities) {
    items.push({
      label: `   ${QUALITY_LABELS[quality]}${quality === config.downloads.quality ? '   (default)' : ''}`,
      click: () => startDownload(quality, false, downloadMenuTargetId),
    });
  }
  items.push({ type: 'separator' }, { label: 'Open downloads', click: openDownloadsWindow });
  Menu.buildFromTemplate(items).popup({ window: mainWindow });
}

async function startDownload(quality, offline = false, targetId = null) {
  if (!downloadManager) return;
  const url = targetId
    ? `https://www.youtube.com/watch?v=${targetId}`
    : (contentView?.webContents.getURL() || '');
  downloadMenuTargetId = null;
  if (!extractVideoId(url)) {
    toast('Open a YouTube video first, then press Download.', 'info');
    return;
  }
  try {
    const job = await downloadManager.start(url, quality, { offline });
    openDownloadsWindow();
    toast(offline
      ? `Saving inside the app: ${QUALITY_LABELS[quality]}`
      : `Download started: ${QUALITY_LABELS[quality]}`, 'success', {
      label: 'View downloads',
      action: 'open-downloads',
    });
    return job;
  } catch (err) {
    toast(`Could not start download: ${err.message}`, 'error');
  }
}

async function runUpdateCheck(force = false, interactive = true) {
  const release = await updater.check({ force, autoCheck: config.updates && config.updates.autoCheck !== false });
  if (!release) {
    if (force) toast('You are on the latest version of HexTube.', 'info');
    return null;
  }
  updateInfo = release;
  if (interactive && mainWindow && !mainWindow.isDestroyed()) {
    const { response } = await dialog.showMessageBox(mainWindow, {
      type: 'info',
      title: 'HexTube update available',
      message: `HexTube ${release.version} is available`,
      detail: 'Update now to download and install automatically (SHA-256 verified), or open the GitHub release page to download manually.',
      buttons: ['Update now', 'Open download page', 'Later'],
      defaultId: 0,
      cancelId: 2,
      noLink: true,
    });
    if (response === 0) installUpdate();
    else if (response === 1) openExternal(release.notes || 'https://github.com/YashDgl/HexTube/releases/latest');
  } else {
    toast(`HexTube ${release.version} is available`, 'info', {
      label: 'Update now',
      action: 'update-install',
    });
  }
  return release;
}

async function installUpdate() {
  if (!updateInfo) return;
  toast('Downloading update…', 'info');
  try {
    const file = await updater.download(updateInfo);
    updater.installAndRestart(file);
  } catch (err) {
    toast(`Update failed: ${err.message}`, 'error');
  }
}

function showAbout() {
  const detail = [
    `Version ${app.getVersion()}`,
    '',
    'An unofficial Windows desktop client for YouTube.',
    'Not affiliated with, endorsed by, or sponsored by YouTube or Google.',
    '',
    'Downloads powered by yt-dlp and FFmpeg.',
    'Sponsor segments by SponsorBlock (sponsor.ajay.app).',
    'Dislike counts by Return YouTube Dislike.',
    'Titles and thumbnails by DeArrow.',
    '',
    `Electron ${process.versions.electron} · Chromium ${process.versions.chrome}`,
  ].join('\n');
  dialog.showMessageBox(mainWindow, {
    type: 'info',
    title: 'About HexTube',
    message: 'HexTube',
    detail,
    buttons: ['Support HexTube', 'OK'],
    defaultId: 1,
    cancelId: 1,
    noLink: true,
  }).then((result) => {
    if (result.response === 0) openExternal('https://github.com/sponsors/YashDgl');
  }).catch(() => {});
}

function setWindowPreset(width, height) {
  if (!mainWindow) return;
  if (mainWindow.isFullScreen()) mainWindow.setFullScreen(false);
  if (mainWindow.isMaximized()) mainWindow.unmaximize();
  const display = screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).workArea;
  const w = Math.min(width, display.width - 24);
  const h = Math.min(height, display.height - 24);
  mainWindow.setBounds({
    x: Math.round(display.x + (display.width - w) / 2),
    y: Math.round(display.y + (display.height - h) / 2),
    width: w,
    height: h,
  });
  sendState();
}

function toggleAlwaysOnTop() {
  setAlwaysOnTop(!config.alwaysOnTop);
}

function setAlwaysOnTop(value) {
  config = setSetting('alwaysOnTop', Boolean(value));
  if (mainWindow) mainWindow.setAlwaysOnTop(Boolean(value));
  sendState();
  updateTrayMenu();
  toast(value ? 'Window will stay on top.' : 'Window is no longer always on top.', 'info');
}

function setZoomSetting(factor) {
  const clamped = Math.min(2, Math.max(0.5, Math.round(Number(factor) * 10) / 10));
  config = setSetting('zoom', clamped);
  applyZoom();
  broadcastSettings();
  sendState();
}

function applyZoom() {
  if (!contentView || contentView.webContents.isDestroyed()) return;
  try {
    contentView.webContents.setZoomFactor(config.zoom || 1);
  } catch {}
}

function openCurrentInBrowser() {
  const url = contentView?.webContents.getURL() || '';
  if (/^https?:/i.test(url)) openExternal(url);
}

function quitApp() {
  isQuitting = true;
  app.quit();
}

/* -------------------------------------------------------------------------- */
/* Child windows                                                              */
/* -------------------------------------------------------------------------- */

function openDownloadsWindow() {
  if (downloadsWindow && !downloadsWindow.isDestroyed()) {
    downloadsWindow.show();
    downloadsWindow.focus();
    return;
  }
  const display = screen.getPrimaryDisplay().workArea;
  const width = Math.min(880, display.width - 40);
  const height = Math.min(680, display.height - 40);
  downloadsWindow = new BrowserWindow({
    width,
    height,
    minWidth: 640,
    minHeight: 480,
    parent: mainWindow || undefined,
    show: false,
    backgroundColor: '#0f0f0f',
    title: 'Downloads - HexTube',
    titleBarStyle: 'hidden',
    titleBarOverlay: { color: '#0f0f0f', symbolColor: '#f1f1f1', height: 44 },
    roundedCorners: true,
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(PRELOAD_DIR, 'downloads.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  downloadsWindow.loadFile(path.join(RENDERER_DIR, 'downloads', 'index.html'));
  downloadsWindow.once('ready-to-show', () => downloadsWindow.show());
  downloadsWindow.on('closed', () => { downloadsWindow = null; });
  downloadsWindow.webContents.on('before-input-event', (event, input) => {
    if (input.type === 'keyDown' && input.key === 'Escape') downloadsWindow.close();
  });
}

function deleteOfflineVideo(identifier) {
  let target = '';
  if (typeof identifier === 'string') {
    let raw = identifier;
    try {
      if (raw.startsWith('file:')) raw = fileURLToPath(raw);
    } catch {}
    if (path.isAbsolute(raw) && fs.existsSync(raw)) target = raw;
  }
  if (!target && downloadManager) {
    const job = downloadManager.getJob(String(identifier || ''));
    if (job) target = downloadManager.resolveJobFile(job);
  }
  if (!target) return false;
  try {
    if (fs.existsSync(target)) fs.unlinkSync(target);
  } catch (err) {
    console.warn('[offline] could not delete file:', err.message);
    return false;
  }
  if (downloadManager) {
    const resolvedTarget = path.resolve(target);
    for (const job of downloadManager.list()) {
      const resolved = downloadManager.resolveJobFile(job);
      if (job.id === identifier || (resolved && path.resolve(resolved) === resolvedTarget)) {
        downloadManager.remove(job.id);
      }
    }
  }
  if (offlineWindow && !offlineWindow.isDestroyed()) {
    offlineWindow.close();
    offlineWindow = null;
  }
  if (contentView && !contentView.webContents.isDestroyed()) {
    contentView.webContents.send('library:changed');
  }
  toast('Deleted from offline library', 'success');
  return true;
}

let offlineCurrentFile = '';

function openOfflinePlayer(idOrPath) {
  let job = null;
  let filePath = '';
  let title = 'Offline video';
  if (typeof idOrPath === 'string' && path.isAbsolute(idOrPath) && fs.existsSync(idOrPath)) {
    filePath = idOrPath;
    title = path.basename(idOrPath).replace(/\.[^.]+$/, '');
  } else {
    job = downloadManager ? downloadManager.getJob(String(idOrPath || '')) : null;
    filePath = job && downloadManager ? downloadManager.resolveJobFile(job) : '';
    title = (job && job.title) || title;
  }
  if (!filePath || !fs.existsSync(filePath)) {
    toast('That offline video is no longer available.', 'error');
    return;
  }
  if (offlineWindow && !offlineWindow.isDestroyed() && offlineCurrentFile === filePath) {
    offlineWindow.show();
    offlineWindow.focus();
    return;
  }
  if (offlineWindow && !offlineWindow.isDestroyed()) offlineWindow.close();
  offlineCurrentFile = filePath;
  offlineWindow = new BrowserWindow({
    width: 1100,
    height: 760,
    minWidth: 480,
    minHeight: 360,
    backgroundColor: '#000000',
    title: title || 'Offline player',
    titleBarStyle: 'hidden',
    titleBarOverlay: { color: '#0f0f0f', symbolColor: '#f1f1f1', height: 44 },
    webPreferences: {
      preload: path.join(PRELOAD_DIR, 'offline.js'),
      webSecurity: false,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  offlineWindow.loadFile(path.join(RENDERER_DIR, 'offline', 'index.html'), {
    query: {
      file: pathToFileURL(filePath).href,
      title: title || 'Offline video',
    },
  });
  offlineWindow.once('ready-to-show', () => offlineWindow.show());
  offlineWindow.on('closed', () => { offlineWindow = null; offlineCurrentFile = ''; });
}

function openSettingsWindow() {
  if (settingsWindow && !settingsWindow.isDestroyed()) {
    settingsWindow.show();
    settingsWindow.focus();
    return;
  }
  const display = screen.getPrimaryDisplay().workArea;
  const width = Math.min(760, display.width - 40);
  const height = Math.min(820, display.height - 60);
  settingsWindow = new BrowserWindow({
    width,
    height,
    minWidth: 620,
    minHeight: 560,
    parent: mainWindow || undefined,
    show: false,
    backgroundColor: '#0f0f0f',
    title: 'Settings - HexTube',
    titleBarStyle: 'hidden',
    titleBarOverlay: { color: '#0f0f0f', symbolColor: '#f1f1f1', height: 44 },
    roundedCorners: true,
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(PRELOAD_DIR, 'settings.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  settingsWindow.loadFile(path.join(RENDERER_DIR, 'settings', 'index.html'));
  settingsWindow.once('ready-to-show', () => settingsWindow.show());
  settingsWindow.on('closed', () => { settingsWindow = null; });
  settingsWindow.webContents.on('before-input-event', (event, input) => {
    if (input.type === 'keyDown' && input.key === 'Escape') settingsWindow.close();
  });
}

async function openMiniPlayer() {
  if (!contentView || contentView.webContents.isDestroyed()) return;
  const url = contentView.webContents.getURL();
  const videoId = extractVideoId(url);
  if (!videoId) {
    toast('Open a video first to use the mini player.', 'info');
    return;
  }
  const withTimeout = (promise, ms, fallback) => Promise.race([
    promise,
    new Promise((resolve) => setTimeout(() => resolve(fallback), ms)),
  ]);
  let start = 0;
  try {
    start = await withTimeout(contentView.webContents.executeJavaScript(
      '(() => { const v = document.querySelector("video"); return v && isFinite(v.currentTime) ? v.currentTime : 0; })()'
    ), 1500, 0);
  } catch {}
  try {
    await withTimeout(contentView.webContents.executeJavaScript(
      '(() => { const v = document.querySelector("video"); if (v) v.pause(); })()'
    ), 1500, null);
  } catch {}

  let title = contentView.webContents.getTitle() || 'YouTube';
  title = title.replace(/\s+-\s+YouTube$/i, '').trim();
  const nextInfo = {
    videoId,
    start: Math.max(0, Math.floor(Number(start) || 0)),
    title,
  };
  if (miniWindow && !miniWindow.isDestroyed()
    && miniInfo && miniInfo.videoId === nextInfo.videoId
    && Math.abs((miniInfo.start || 0) - nextInfo.start) < 2) {
    miniWindow.show();
    miniWindow.focus();
    return;
  }
  if (miniWindow && !miniWindow.isDestroyed()) miniWindow.close();
  miniInfo = nextInfo;

  const display = screen.getPrimaryDisplay().workArea;
  const width = 520;
  const height = 336;
  let x = display.x + display.width - width - 24;
  let y = display.y + display.height - height - 24;
  if (mainWindow) {
    const mb = mainWindow.getBounds();
    x = Math.max(display.x + 8, Math.min(mb.x + mb.width - width - 24, display.x + display.width - width - 8));
    y = Math.max(display.y + 8, Math.min(mb.y + mb.height - height - 24, display.y + display.height - height - 8));
  }

  if (!miniServer) {
    try {
      miniServer = await createMiniServer(RENDERER_DIR);
    } catch (err) {
      console.warn('[mini] local server unavailable:', err.message);
    }
  }

  miniWindow = new BrowserWindow({
    width,
    height,
    minWidth: 320,
    minHeight: 220,
    x,
    y,
    frame: false,
    resizable: true,
    alwaysOnTop: true,
    skipTaskbar: false,
    show: false,
    backgroundColor: '#0f0f0f',
    roundedCorners: true,
    title: 'Mini player - HexTube',
    webPreferences: {
      preload: path.join(PRELOAD_DIR, 'mini.js'),
      partition: 'persist:youtube',
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: false,
      autoplayPolicy: 'no-user-gesture-required',
    },
  });
  if (miniServer) {
    miniWindow.loadURL(miniServer.url).catch(() => {
      miniWindow.loadFile(path.join(RENDERER_DIR, 'mini', 'index.html'));
    });
  } else {
    miniWindow.loadFile(path.join(RENDERER_DIR, 'mini', 'index.html'));
  }
  miniWindow.once('ready-to-show', () => miniWindow.show());
  miniWindow.on('closed', () => {
    miniWindow = null;
    miniInfo = null;
  });
}

/* -------------------------------------------------------------------------- */
/* Settings                                                                   */
/* -------------------------------------------------------------------------- */

function publicSettings() {
  return {
    adFree: Boolean(config.adFree),
    sponsorBlock: {
      enabled: Boolean(config.sponsorBlock.enabled),
      categories: [...config.sponsorBlock.categories],
    },
    returnDislike: Boolean(config.returnDislike),
    zoom: config.zoom,
    dearrow: config.dearrow,
    filters: config.filters,
    appearance: config.appearance,
    player: config.player,
    page: config.page,
    privacy: config.privacy,
    series: config.series,
    search: config.search,
    downloadButton: Boolean(config.downloadButton),
  };
}

function broadcastSettings() {
  const pub = publicSettings();
  if (contentView && !contentView.webContents.isDestroyed()) {
    contentView.webContents.send('settings:update', pub);
  }
  if (toolbarView && !toolbarView.webContents.isDestroyed()) {
    toolbarView.webContents.send('settings:update', pub);
  }
  if (settingsWindow && !settingsWindow.isDestroyed()) {
    settingsWindow.webContents.send('settings:update', config);
  }
  if (downloadsWindow && !downloadsWindow.isDestroyed()) {
    downloadsWindow.webContents.send('settings:update', config);
  }
  if (offlineWindow && !offlineWindow.isDestroyed()) {
    offlineWindow.webContents.send('settings:update', pub);
  }
}

function applyAllSettings({ initial = false } = {}) {
  if (!mainWindow) return;
  mainWindow.setAlwaysOnTop(Boolean(config.alwaysOnTop));
  applyZoom();
  if (downloadManager) {
    downloadManager.setOutputDir(config.downloads.folder || defaultDownloadDir());
  }
  registerMediaKeys();
  if (!initial) {
    broadcastSettings();
    sendState();
    updateTrayMenu();
  }
}

function applySetting(key, value) {
  if (!isValidSettingPath(key)) return config;
  config = setSetting(key, value);
  applyAllSettings();
  if (key === 'startWithWindows') applyLoginItem();
  return config;
}

function defaultDownloadDir() {
  return path.join(app.getPath('videos'), 'HexTube');
}

function applyLoginItem() {
  if (!app.isPackaged) return;
  try {
    app.setLoginItemSettings({
      openAtLogin: Boolean(config.startWithWindows),
      path: process.execPath,
      args: [],
    });
  } catch {}
}

function registerMediaKeys() {
  globalShortcut.unregisterAll();
  if (!config.mediaKeys) return;
  const bindings = [
    ['MediaPlayPause', () => playerCommand('playpause')],
    ['MediaNextTrack', () => playerCommand('next')],
    ['MediaPreviousTrack', () => playerCommand('prev')],
  ];
  for (const [accelerator, handler] of bindings) {
    try {
      globalShortcut.register(accelerator, handler);
    } catch {}
  }
}

function playerCommand(command) {
  if (!contentView || contentView.webContents.isDestroyed()) return;
  const script = command === 'playpause'
    ? '(() => { const v = document.querySelector("video"); if (!v) return; if (v.paused) v.play().catch(()=>{}); else v.pause(); })()'
    : command === 'next'
      ? '(() => { const b = document.querySelector(".ytp-next-button"); if (b) b.click(); })()'
      : '(() => { const b = document.querySelector(".ytp-prev-button"); if (b) b.click(); })()';
  contentView.webContents.executeJavaScript(script).catch(() => {});
}

/* -------------------------------------------------------------------------- */
/* Tray and notifications                                                     */
/* -------------------------------------------------------------------------- */

function createTray() {
  try {
    const icon = nativeImage.createFromPath(path.join(ASSETS_DIR, 'tray.png'));
    tray = new Tray(icon);
    tray.setToolTip(APP_NAME);
    updateTrayMenu();
    tray.on('click', () => {
      if (!mainWindow) return;
      if (mainWindow.isVisible() && mainWindow.isFocused()) mainWindow.hide();
      else {
        mainWindow.show();
        mainWindow.focus();
      }
    });
    tray.on('double-click', () => {
      if (!mainWindow) return;
      mainWindow.show();
      mainWindow.focus();
    });
  } catch (err) {
    console.warn('[main] Tray unavailable:', err.message);
  }
}

function updateTrayMenu() {
  if (!tray || tray.isDestroyed()) return;
  const visible = mainWindow ? mainWindow.isVisible() : false;
  const template = [
    {
      label: visible ? 'Hide YouTube' : 'Show YouTube',
      click: () => {
        if (!mainWindow) return;
        if (mainWindow.isVisible()) mainWindow.hide();
        else {
          mainWindow.show();
          mainWindow.focus();
        }
      },
    },
    { label: isPlaying ? 'Pause' : 'Play', click: () => playerCommand('playpause') },
    { label: 'Mini player', click: openMiniPlayer },
    { label: 'Downloads', click: openDownloadsWindow },
    { label: 'Offline library', click: showOfflineLibrary },
    { label: 'Settings', click: openSettingsWindow },
    { type: 'separator' },
    {
      label: 'Always on top',
      type: 'checkbox',
      checked: Boolean(config.alwaysOnTop),
      click: (item) => setAlwaysOnTop(item.checked),
    },
    { type: 'separator' },
    { label: 'Quit HexTube', click: quitApp },
  ];
  tray.setContextMenu(Menu.buildFromTemplate(template));
}

function notifyDownloadComplete(job) {
  if (!Notification.isSupported()) return;
  try {
    const notification = new Notification({
      title: 'Download complete',
      body: job.title || job.fileName || 'YouTube video',
      icon: path.join(ASSETS_DIR, 'icon.png'),
      silent: false,
    });
    notification.on('click', openDownloadsWindow);
    notification.show();
  } catch {}
}

function toast(message, type = 'info', action = null) {
  if (!contentView || contentView.webContents.isDestroyed()) return;
  contentView.webContents.send('toast', { message, type, action });
}

/* -------------------------------------------------------------------------- */
/* Downloads                                                                  */
/* -------------------------------------------------------------------------- */

let youtubeCookieCache = { at: 0, file: '' };

// Export ONLY anonymous visitor cookies to yt-dlp. Signed-in auth cookies make
// YouTube return SABR storyboard-only player responses to yt-dlp (zero media
// formats -> "Requested format is not available"), while visitor cookies give
// full format lists and avoid bot checks.
const VISITOR_COOKIES = new Set([
  'VISITOR_INFO1_LIVE', 'VISITOR_PRIVACY_METADATA', 'PREF',
  '__Secure-YNID', '__Secure-ROLLOUT_TOKEN', 'YSC', 'GPS', 'CONSISTENCY',
]);

async function youtubeCookieFile() {
  if (youtubeCookieCache.file && Date.now() - youtubeCookieCache.at < 20000
    && fs.existsSync(youtubeCookieCache.file)) return youtubeCookieCache.file;
  try {
    const ses = session.fromPartition('persist:youtube');
    await ses.cookies.flushStore();
    const cookies = await ses.cookies.get({ url: 'https://www.youtube.com/' });
    const lines = ['# Netscape HTTP Cookie File'];
    for (const c of cookies) {
      if (!VISITOR_COOKIES.has(c.name)) continue;
      if (!/(^|\.)youtube\.com$|(^|\.)google\.com$/.test(c.domain || '')) continue;
      const domain = c.domain.startsWith('.') ? c.domain : `.${c.domain}`;
      const includeSub = c.domain.startsWith('.') ? 'TRUE' : 'FALSE';
      const secure = c.secure ? 'TRUE' : 'FALSE';
      const expires = c.expirationDate && c.expirationDate > 0 ? Math.floor(c.expirationDate) : 0;
      lines.push([domain, includeSub, c.path || '/', secure, expires, c.name, c.value].join('\t'));
    }
    const file = path.join(app.getPath('userData'), 'yt-cookies.txt');
    fs.writeFileSync(file, lines.join('\n') + '\n', { mode: 0o600 });
    youtubeCookieCache = { at: Date.now(), file };
    return file;
  } catch {
    return '';
  }
}

async function ensureYtdlpUpToDate() {
  if (!downloadManager) return;
  try {
    const version = await downloadManager.version();
    if (version === YTDLP_PINNED_VERSION) return;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12000);
    let buffer;
    try {
      const res = await fetch(
        `https://github.com/yt-dlp/yt-dlp/releases/download/${YTDLP_PINNED_VERSION}/yt-dlp.exe`,
        { signal: controller.signal, headers: { 'User-Agent': `HexTube/${app.getVersion()}` } }
      );
      if (!res.ok) return;
      buffer = Buffer.from(await res.arrayBuffer());
    } finally { clearTimeout(timer); }
    if (crypto.createHash('sha256').update(buffer).digest('hex') !== YTDLP_PINNED_SHA256) return;
    const target = path.join(BIN_DIR, 'yt-dlp.exe');
    let dest = target;
    try {
      const tmp = `${target}.new`;
      fs.writeFileSync(tmp, buffer);
      fs.renameSync(tmp, target);
    } catch {
      const fallbackDir = path.join(app.getPath('userData'), 'bin');
      fs.mkdirSync(fallbackDir, { recursive: true });
      dest = path.join(fallbackDir, 'yt-dlp.exe');
      fs.writeFileSync(dest, buffer);
    }
    downloadManager.setYtdlp(dest);
    console.log('[downloads] Updated yt-dlp to', YTDLP_PINNED_VERSION);
  } catch {}
}

function createDownloadManager() {
  const outputDir = config.downloads.folder || defaultDownloadDir();
  downloadManager = new DownloadManager({
    binDir: BIN_DIR,
    historyFile: path.join(app.getPath('userData'), 'downloads.json'),
    defaultOutputDir: outputDir,
    offlineDir: path.join(app.getPath('userData'), 'offline'),
    cookieProvider: youtubeCookieFile,
    userAgent: CHROME_UA,
  });
  downloadManager.setOutputDir(outputDir);
  let lastAuthToastAt = 0;
  downloadManager.on('update', (job) => {
    if (downloadsWindow && !downloadsWindow.isDestroyed()) {
      downloadsWindow.webContents.send('downloads:update', job);
    }
    if (job.status === 'failed' && Date.now() - lastAuthToastAt > 60000
      && /403|Sign in to confirm|not a bot/i.test(job.error || '')) {
      lastAuthToastAt = Date.now();
      toast('YouTube blocked this download — retry or choose a lower quality', 'error');
    }
    updateDownloadBadge();
  });
  downloadManager.on('completed', (job) => {
    if (downloadsWindow && !downloadsWindow.isDestroyed()) {
      downloadsWindow.webContents.send('downloads:update', job);
    }
    notifyDownloadComplete(job);
    toast(`Download complete: ${job.title}`, 'success', {
      label: 'Open folder',
      action: 'open-downloads-folder',
    });
    updateDownloadBadge();
  });
  downloadManager.on('removed', (id) => {
    if (downloadsWindow && !downloadsWindow.isDestroyed()) {
      downloadsWindow.webContents.send('downloads:removed', id);
    }
    updateDownloadBadge();
  });
}

function updateDownloadBadge() {
  if (!downloadManager) return;
  const count = downloadManager
    .list()
    .filter((job) => ['preparing', 'queued', 'downloading', 'processing'].includes(job.status)).length;
  if (count === lastActiveCount) return;
  lastActiveCount = count;
  sendState();
  updateTrayMenu();
}

function openDownloadFolder(job) {
  if (!job) {
    if (downloadManager) shell.openPath(downloadManager.outputDir);
    return;
  }
  if (job.filePath && fs.existsSync(job.filePath)) {
    shell.showItemInFolder(job.filePath);
  } else if (downloadManager) {
    shell.openPath(downloadManager.outputDir);
  }
}

/* -------------------------------------------------------------------------- */
/* Session, IPC, security                                                     */
/* -------------------------------------------------------------------------- */

function setupSession() {
  const ses = session.fromPartition('persist:youtube');
  ses.setUserAgent(CHROME_UA);
  setupAdBlocking(ses);
  const allowed = new Set([
    'fullscreen',
    'notifications',
    'clipboard-sanitized-write',
    'clipboard-read',
    'pointerLock',
    'background-sync',
  ]);
  ses.setPermissionRequestHandler((wc, permission, callback) => {
    callback(allowed.has(permission));
  });
  ses.setPermissionCheckHandler((wc, permission) => allowed.has(permission));

  ses.on('will-download', (event, item) => {
    try {
      const dir = app.getPath('downloads');
      const original = item.getFilename() || 'download';
      const ext = path.extname(original);
      const base = path.basename(original, ext);
      let savePath = path.join(dir, original);
      let n = 1;
      while (fs.existsSync(savePath)) {
        savePath = path.join(dir, `${base} (${n})${ext}`);
        n += 1;
      }
      item.setSavePath(savePath);
      item.once('done', (e, state) => {
        if (state === 'completed') {
          toast(`Saved to Downloads: ${path.basename(savePath)}`, 'success', {
            label: 'Show file',
            action: 'open-last-download',
          });
          shell.showItemInFolder(savePath);
        }
      });
    } catch {}
  });
}

function setupAdBlocking(ses) {
  // Network-level blocking, Brave-style: only advertising/telemetry hosts and
  // YouTube's ad endpoints. Never touch player/manifest or timestamped media.
  const urls = [
    '*://*.doubleclick.net/*',
    '*://*.googleadservices.com/*',
    '*://*.googlesyndication.com/*',
    '*://*.googleadexchange.com/*',
    '*://*.2mdn.net/*',
    '*://adservice.google.com/*',
    '*://www.google.com/pagead/*',
    '*://www.youtube.com/pagead/*',
    '*://*.youtube.com/pagead/*',
    '*://www.youtube.com/api/stats/ads*',
    '*://*.youtube.com/api/stats/ads*',
    '*://www.youtube.com/api/stats/atr*',
    '*://www.youtube.com/ptracking*',
    '*://*.youtube.com/ptracking*',
    '*://www.youtube.com/get_midroll_info*',
    '*://*.youtube.com/get_midroll_info*',
  ];
  try {
    ses.webRequest.onBeforeRequest({ urls }, (details, callback) => {
      callback({ cancel: Boolean(config && config.adFree !== false) });
    });
  } catch (err) {
    console.warn('[ads] network blocker unavailable:', err && err.message);
  }

  // Ghost mode: cancel watch-time/QoE/analytics pings only. Never touches
  // player manifests, media URLs, login, or search.
  const telemetry = [
    '*://www.youtube.com/api/stats/watchtime*',
    '*://*.youtube.com/api/stats/watchtime*',
    '*://youtube.com/api/stats/watchtime*',
    '*://www.youtube.com/api/stats/qoe*',
    '*://*.youtube.com/api/stats/qoe*',
    '*://youtube.com/api/stats/qoe*',
    '*://www.youtube.com/api/stats/playback*',
    '*://*.youtube.com/api/stats/playback*',
    '*://youtube.com/api/stats/playback*',
    '*://www.youtube.com/api/live_stats*',
    '*://*.youtube.com/api/live_stats*',
    '*://youtube.com/api/live_stats*',
    '*://*.google-analytics.com/*',
    '*://*.googletagmanager.com/*',
  ];
  try {
    ses.webRequest.onBeforeRequest({ urls: telemetry }, (details, callback) => {
      callback({ cancel: Boolean(config && config.privacy && config.privacy.ghostMode) });
    });
  } catch {}
}

function setupIpc() {
  ipcMain.handle('app:state', () => getAppState());

  ipcMain.on('nav', (event, action) => {
    if (action === 'back') goBack();
    else if (action === 'forward') goForward();
    else if (action === 'reload') reloadPage();
    else if (action === 'home') goHome();
  });

  ipcMain.on('nav:search', (event, query) => {
    const q = String(query || '').trim().slice(0, 200);
    if (!q || !contentView || contentView.webContents.isDestroyed()) return;
    showingError = false;
    contentView.webContents
      .loadURL(`https://www.youtube.com/results?search_query=${encodeURIComponent(q)}`)
      .catch(() => {});
  });

  ipcMain.on('nav:url', (event, url) => {
    if (!contentView || contentView.webContents.isDestroyed()) return;
    if (!isYouTubeUrl(String(url || ''))) return;
    showingError = false;
    contentView.webContents.loadURL(String(url)).catch(() => {});
  });

  ipcMain.on('toolbar:search', (event, expanded) => setToolbarExpanded(Boolean(expanded)));

  ipcMain.on('download:menu', showDownloadMenu);
  ipcMain.on('download:menuForId', (event, videoId) => showDownloadMenuForId(videoId));
  ipcMain.on('nav:offlineLibrary', showOfflineLibrary);
  ipcMain.on('window:downloads', openDownloadsWindow);
  ipcMain.on('window:settings', openSettingsWindow);
  ipcMain.on('window:mini', () => openMiniPlayer());
  ipcMain.on('menu:show', showAppMenu);
  ipcMain.on('window:control', (event, action) => {
    if (!mainWindow) return;
    if (action === 'minimize') mainWindow.minimize();
    else if (action === 'maximize') {
      if (mainWindow.isMaximized()) mainWindow.unmaximize();
      else mainWindow.maximize();
    } else if (action === 'close') mainWindow.close();
  });
  ipcMain.on('window:pin', toggleAlwaysOnTop);

  ipcMain.handle('settings:get', () => config);
  ipcMain.handle('settings:public', () => publicSettings());
  ipcMain.handle('settings:set', (event, key, value) => applySetting(key, value));
  ipcMain.handle('settings:reset', () => {
    config = resetConfig();
    applyAllSettings();
    applyLoginItem();
    return config;
  });
  ipcMain.handle('settings:chooseFolder', async () => {
    const result = await dialog.showOpenDialog(settingsWindow || mainWindow, {
      title: 'Choose download folder',
      properties: ['openDirectory', 'createDirectory'],
      defaultPath: config.downloads.folder || defaultDownloadDir(),
    });
    if (result.canceled || !result.filePaths.length) return null;
    const folder = result.filePaths[0];
    config = setSetting('downloads.folder', folder);
    applyAllSettings();
    return folder;
  });
  ipcMain.handle('settings:export', async () => {
    const result = await dialog.showSaveDialog(mainWindow || undefined, {
      title: 'Export settings',
      defaultPath: 'youtube-desktop-settings.json',
      filters: [{ name: 'JSON files', extensions: ['json'] }],
    });
    if (result.canceled || !result.filePath) return false;
    try {
      fs.writeFileSync(result.filePath, exportConfig(), 'utf8');
      return true;
    } catch (err) {
      dialog.showErrorBox('Could not export settings', String(err && err.message ? err.message : err));
      return false;
    }
  });
  ipcMain.handle('settings:import', async () => {
    const result = await dialog.showOpenDialog(mainWindow || undefined, {
      title: 'Import settings',
      properties: ['openFile'],
      filters: [{ name: 'JSON files', extensions: ['json'] }, { name: 'All files', extensions: ['*'] }],
    });
    if (result.canceled || !result.filePaths.length) return null;
    try {
      config = importConfig(fs.readFileSync(result.filePaths[0], 'utf8'));
      applyAllSettings();
      applyLoginItem();
      return config;
    } catch (err) {
      dialog.showErrorBox('Could not import settings', String(err && err.message ? err.message : err));
      return null;
    }
  });
  ipcMain.handle('updates:check', (event, force) => runUpdateCheck(Boolean(force), false));
  ipcMain.on('updates:install', () => installUpdate());
  ipcMain.handle('settings:versions', async () => ({
    app: app.getVersion(),
    electron: process.versions.electron,
    chrome: process.versions.chrome,
    node: process.versions.node,
    ytdlp: downloadManager ? await downloadManager.version() : '',
    packaged: app.isPackaged,
  }));
  ipcMain.handle('settings:downloadsFolder', () => (downloadManager ? downloadManager.outputDir : ''));
  ipcMain.handle('settings:openFolder', () => {
    if (downloadManager) return shell.openPath(downloadManager.outputDir);
    return '';
  });
  ipcMain.on('settings:openExternal', (event, url) => openExternal(url));

  ipcMain.handle('library:list', () => {
    if (!downloadManager) return [];
    const known = new Map();
    const items = [];
    for (const job of downloadManager.list()) {
      if (!job.offline || job.status !== 'completed') continue;
      const resolved = downloadManager.resolveJobFile(job);
      if (!resolved) continue;
      const item = {
        id: job.id,
        title: job.title || 'Downloaded video',
        channel: job.channel || '',
        quality: job.qualityLabel || QUALITY_LABELS[job.quality] || '',
        duration: job.duration || null,
        size: job.totalBytes || 0,
        thumb: job.thumbnail || (job.videoId ? `https://i.ytimg.com/vi/${job.videoId}/mqdefault.jpg` : ''),
        filePath: resolved,
      };
      known.set(path.resolve(job.filePath), item);
      items.push(item);
    }
    // Also show any completed files in the private folder even if history was lost.
    try {
      const dir = downloadManager.offlineDir;
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        if (!entry.isFile() || /\.(part|tmp|crdownload)$/i.test(entry.name)) continue;
        if (!/\.(mp4|mkv|webm|mp3|m4a|mov)$/i.test(entry.name)) continue;
        const full = path.join(dir, entry.name);
        const resolved = path.resolve(full);
        if (known.has(resolved)) continue;
        const idMatch = entry.name.match(/\[([A-Za-z0-9_-]{11})\]/);
        const videoId = idMatch ? idMatch[1] : '';
        items.push({
          id: full,
          title: entry.name.replace(/\.[^.]+$/, '').replace(/\s*\[[A-Za-z0-9_-]{11}\]\s*$/, ''),
          channel: '',
          quality: 'Saved offline',
          duration: null,
          size: fs.statSync(full).size,
          thumb: videoId ? `https://i.ytimg.com/vi/${videoId}/mqdefault.jpg` : '',
          filePath: full,
        });
      }
    } catch {}
    return items;
  });
  ipcMain.on('library:play', (event, id) => openOfflinePlayer(id));
  ipcMain.handle('library:delete', (event, id) => deleteOfflineVideo(id));
  ipcMain.handle('offline:delete', (event, idOrPath) => deleteOfflineVideo(idOrPath));
  ipcMain.on('offline:close', () => offlineWindow?.close());
  ipcMain.on('offline:chrome', (event, visible) => {
    if (!offlineWindow || offlineWindow.isDestroyed()) return;
    try {
      offlineWindow.setTitleBarOverlay(visible
        ? { color: '#0f0f0f', symbolColor: '#f1f1f1', height: 44 }
        : { color: '#000000', symbolColor: '#00000000', height: 44 });
    } catch {}
  });
  ipcMain.on('library:openDownloads', () => openDownloadsWindow());
  ipcMain.on('library:retry', () => goHome());

  ipcMain.handle('downloads:list', () => (downloadManager ? downloadManager.list() : []));
  ipcMain.handle('downloads:outputDir', () => (downloadManager ? downloadManager.outputDir : ''));
  ipcMain.handle('downloads:offlineDir', () => (downloadManager ? downloadManager.offlineDir : ''));
  ipcMain.handle('downloads:start', (event, quality, offline) => startDownload(quality, Boolean(offline)));
  ipcMain.on('downloads:playOffline', (event, id) => openOfflinePlayer(id));
  ipcMain.on('downloads:cancel', (event, id) => downloadManager?.cancel(String(id)));
  ipcMain.on('downloads:retry', (event, id) => downloadManager?.retry(String(id)));
  ipcMain.on('downloads:remove', (event, id) => downloadManager?.remove(String(id)));
  ipcMain.on('downloads:openFolder', (event, id) => {
    const job = downloadManager?.getJob(String(id));
    openDownloadFolder(job);
  });
  ipcMain.on('downloads:openFile', (event, id) => {
    const job = downloadManager?.getJob(String(id));
    if (job && job.filePath && fs.existsSync(job.filePath)) shell.openPath(job.filePath);
  });
  ipcMain.on('downloads:openDir', () => {
    if (downloadManager) shell.openPath(downloadManager.outputDir);
  });
  ipcMain.on('downloads:clearCompleted', () => {
    downloadManager?.clearCompleted();
  });

  ipcMain.handle('extras:sponsorblock', (event, videoId, categories) => {
    return getSponsorSegments(String(videoId || ''), Array.isArray(categories) ? categories : []);
  });
  ipcMain.handle('extras:dearrow', (event, videoId) => getDeArrow(String(videoId || '')));
  ipcMain.handle('extras:dislikes', (event, videoId) => {
    return getDislikes(String(videoId || ''));
  });

  ipcMain.handle('mini:info', () => miniInfo);
  ipcMain.on('mini:close', () => {
    if (miniWindow && !miniWindow.isDestroyed()) miniWindow.close();
  });
  ipcMain.on('mini:openInApp', () => {
    if (miniInfo && contentView && !contentView.webContents.isDestroyed()) {
      const url = `https://www.youtube.com/watch?v=${encodeURIComponent(miniInfo.videoId)}&t=${miniInfo.start}s`;
      contentView.webContents.loadURL(url).catch(() => {});
      if (mainWindow) {
        mainWindow.show();
        mainWindow.focus();
      }
    }
    if (miniWindow && !miniWindow.isDestroyed()) miniWindow.close();
  });

  ipcMain.on('toast:action', (event, action) => {
    if (action === 'open-downloads') openDownloadsWindow();
    else if (action === 'open-downloads-folder') {
      if (downloadManager) shell.openPath(downloadManager.outputDir);
    } else if (action === 'reload') reloadPage();
    else if (action === 'open-settings') openSettingsWindow();
    else if (action === 'sign-in') startBrowserSignIn();
    else if (action === 'open-youtube-browser') openExternal(HOME_URL);
    else if (action === 'update-install') installUpdate();
    else if (action === 'open-last-download') {
      const last = downloadManager?.list().find((j) => j.status === 'completed' && j.filePath);
      if (last) shell.showItemInFolder(last.filePath);
    }
  });

  ipcMain.on('app:openExternal', (event, url) => openExternal(url));
}

/* -------------------------------------------------------------------------- */
/* Testing helpers                                                            */
/* -------------------------------------------------------------------------- */

function waitForContentLoad(timeout = 25000) {
  return new Promise((resolve) => {
    if (!contentView || contentView.webContents.isDestroyed()) return resolve(false);
    let done = false;
    const finish = (value) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      resolve(value);
    };
    const timer = setTimeout(() => finish(false), timeout);
    contentView.webContents.once('did-finish-load', () => finish(true));
  });
}

function waitForContentReady(timeout = 30000) {
  return new Promise((resolve) => {
    if (!contentView || contentView.webContents.isDestroyed()) return resolve(false);
    const wc = contentView.webContents;
    const ready = () => !showingError && !wc.isLoading() && /^https?:/i.test(wc.getURL());
    if (ready()) return resolve(true);
    let done = false;
    const handler = () => {
      if (!done && ready()) finish(true);
    };
    const timer = setTimeout(() => finish(false), timeout);
    function finish(value) {
      if (done) return;
      done = true;
      clearTimeout(timer);
      wc.removeListener('did-finish-load', handler);
      wc.removeListener('dom-ready', handler);
      resolve(value);
    }
    wc.on('did-finish-load', handler);
    wc.on('dom-ready', handler);
  });
}

async function scheduleLoginTest() {
  let childWindows = 0;
  app.on('browser-window-created', () => {
    childWindows += 1;
  });

  try {
    await waitForContentReady(30000);
    await delay(1500);
    const click = await contentView.webContents.executeJavaScript(`(() => {
      const isAuth = (href) => /accounts\\.google\\.com|accounts\\.youtube\\.com/i.test(href || '');
      const anchors = [...document.querySelectorAll('a[href]')].filter((a) => isAuth(a.href));
      const info = anchors.slice(0, 8).map((a) => ({
        text: (a.innerText || a.textContent || '').trim().slice(0, 40),
        href: a.href,
        target: a.target,
      }));
      let signIn = anchors.find((a) => /sign\\s*in/i.test(a.innerText || a.textContent || ''));
      if (!signIn) signIn = anchors[0];
      if (signIn) {
        signIn.click();
        return { via: 'anchor', clicked: true, info };
      }
      const candidates = [...document.querySelectorAll('button, ytd-button-renderer, tp-yt-paper-button, a')];
      const el = candidates.find((node) => /sign\\s*in/i.test((node.innerText || '').trim()));
      if (el) {
        el.click();
        return { via: el.tagName.toLowerCase(), clicked: true, info, text: (el.innerText || '').trim().slice(0, 60) };
      }
      return { clicked: false, info };
    })()`, true);
    console.log('[login-test] click ' + JSON.stringify(click));

    let started = false;
    for (let i = 0; i < 20 && !started; i += 1) {
      await delay(500);
      started = isBrowserSignInRunning();
    }
    console.log('[login-test] running ' + started);
    console.log('[login-test] child windows ' + childWindows);
    if (!started) {
      console.log('[login-test] url ' + contentView.webContents.getURL());
      return;
    }

    await delay(5000);
    cancelBrowserSignIn('login-test');
    let toasts = '';
    const deadline = Date.now() + 15000;
    while (Date.now() < deadline && !toasts) {
      await delay(1000);
      toasts = await contentView.webContents.executeJavaScript(
        `[...document.querySelectorAll('.ytd-desktop-toast .msg')].map((el) => el.textContent).join(' | ')`,
        true
      ).catch(() => '');
    }
    console.log('[login-test] toast ' + JSON.stringify(toasts));
    console.log('[login-test] running after cancel ' + isBrowserSignInRunning());
  } catch (err) {
    console.error('[login-test] failed', err && err.stack ? err.stack : err);
  } finally {
    setTimeout(() => app.quit(), 800);
  }
}

async function scheduleScreenshots() {
  const dir = path.join(ROOT, 'screenshots');
  fs.mkdirSync(dir, { recursive: true });
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  const captureTarget = async (target, name, hints = []) => {
    for (let attempt = 0; attempt < 4; attempt += 1) {
      try {
        const sources = await desktopCapturer.getSources({
          types: ['window'],
          thumbnailSize: { width: 1600, height: 1000 },
        });
        let wantedId = '';
        try {
          wantedId = target && !target.isDestroyed() ? target.getMediaSourceId() : '';
        } catch {}
        const source = sources.find((s) => s.id === wantedId)
          || sources.find((s) => hints.some((hint) => s.name && s.name.includes(hint)));
        if (source) {
          fs.writeFileSync(path.join(dir, name), source.thumbnail.toPNG());
          console.log('[screenshot] wrote', name, '<-', source.name);
          return true;
        }
      } catch (err) {
        console.warn('[screenshot] capture attempt failed:', err.message);
      }
      await sleep(800);
    }
    console.warn('[screenshot] could not capture', name);
    return false;
  };

  const capturePage = async (target, name) => {
    if (!target || !target.webContents || target.webContents.isDestroyed()) return false;
    try {
      const image = await target.webContents.capturePage();
      if (!image.isEmpty()) {
        fs.writeFileSync(path.join(dir, name), image.toPNG());
        console.log('[screenshot] wrote', name, '<- capturePage');
        return true;
      }
    } catch (err) {
      console.warn('[screenshot] page capture failed:', name, err.message);
    }
    return false;
  };

  let testJob = null;

  try {
    for (let i = 0; i < 30 && !(mainWindow && mainWindow.isVisible()); i += 1) {
      await sleep(150);
    }
    await sleep(900);
    if (!(await capturePage(toolbarView, '01-splash.png'))) {
      await captureTarget(mainWindow, '01-splash.png', ['HexTube']);
    }

    await waitForContentReady(30000);
    endSplash(true);
    await sleep(1600);
    await captureTarget(mainWindow, '02-home.png', ['YouTube']);

    try {
      await contentView.webContents.loadURL('https://www.youtube.com/watch?v=jNQXAC9IVRw');
    } catch {}
    await sleep(6500);
    await captureTarget(mainWindow, '03-watch.png', ['YouTube']);

    try {
      await contentView.webContents.executeJavaScript(
        '(() => { const v = document.querySelector("video"); if (v) { v.currentTime = 2; v.pause(); } })()'
      );
    } catch {}
    await openMiniPlayer();
    await sleep(9000);
    if (!(await capturePage(miniWindow, '06-mini.png'))) {
      await captureTarget(miniWindow, '06-mini.png', ['Mini player']);
    }
    if (miniWindow && !miniWindow.isDestroyed()) miniWindow.close();
    await sleep(500);

    openDownloadsWindow();
    await sleep(500);
    testJob = await startDownload('720');
    for (let i = 0; i < 30 && testJob; i += 1) {
      const job = downloadManager.getJob(testJob.id);
      if (job && (job.status === 'completed' || job.status === 'failed')) break;
      await sleep(1000);
    }
    await sleep(700);
    if (!(await capturePage(downloadsWindow, '04-downloads.png'))) {
      await captureTarget(downloadsWindow, '04-downloads.png', ['Downloads']);
    }

    openSettingsWindow();
    await sleep(1800);
    if (!(await capturePage(settingsWindow, '05-settings.png'))) {
      await captureTarget(settingsWindow, '05-settings.png', ['Settings']);
    }

    if (downloadsWindow && !downloadsWindow.isDestroyed()) downloadsWindow.close();
    if (settingsWindow && !settingsWindow.isDestroyed()) settingsWindow.close();
    await sleep(600);

    try {
      await contentView.webContents.loadURL('https://www.youtube.com/');
    } catch {}
    await sleep(2800);
    setWindowPreset(520, 900);
    await sleep(1400);
    await captureTarget(mainWindow, '07-compact.png', ['YouTube']);

    if (toolbarView && !toolbarView.webContents.isDestroyed()) {
      toolbarView.webContents.send('search:focus');
    }
    await sleep(900);
    await captureTarget(mainWindow, '08-compact-search.png', ['YouTube']);

    setWindowPreset(420, 820);
    await sleep(1200);
    await captureTarget(mainWindow, '09-narrow.png', ['YouTube']);
  } catch (err) {
    console.warn('[screenshot] sequence error:', err.message);
  } finally {
    if (testJob && downloadManager) {
      try {
        downloadManager.cancel(testJob.id);
        await sleep(1200);
        const job = downloadManager.getJob(testJob.id);
        if (job && job.filePath) {
          try { fs.unlinkSync(job.filePath); } catch {}
        }
        downloadManager.remove(testJob.id);
      } catch {}
    }
    isQuitting = true;
    app.quit();
  }
}

async function scheduleMiniTest() {
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  try {
    await waitForContentLoad(30000);
    await contentView.webContents.loadURL('https://www.youtube.com/watch?v=jNQXAC9IVRw');
    await sleep(5000);
    await openMiniPlayer();
    await sleep(14000);
    if (miniWindow && !miniWindow.webContents.isDestroyed()) {
      const image = await miniWindow.webContents.capturePage();
      fs.mkdirSync(path.join(ROOT, 'screenshots'), { recursive: true });
      fs.writeFileSync(path.join(ROOT, 'screenshots', 'mini-test.png'), image.toPNG());
      console.log('MINI_TEST_DONE');
    }
  } catch (err) {
    console.error('MINI_TEST_ERROR', err && err.stack ? err.stack : err);
  } finally {
    isQuitting = true;
    app.quit();
  }
}

async function scheduleSmokeTest() {
  try {
    await waitForContentLoad(25000);
    await new Promise((r) => setTimeout(r, 2500));
    await contentView.webContents.loadURL('https://www.youtube.com/watch?v=jNQXAC9IVRw')
      .catch((e) => { if (!/ERR_ABORTED|-3/.test(String(e && e.message))) throw e; });
    await waitForContentLoad(20000);
    await new Promise((r) => setTimeout(r, 7000));
    const readState = () => contentView.webContents.executeJavaScript(`(() => {
      const v = document.querySelector('video');
      return {
        url: location.href,
        title: document.title,
        hasPlayer: !!document.querySelector('#movie_player'),
        hasVideo: !!v,
        duration: v && isFinite(v.duration) ? v.duration : null,
        currentTime: v ? v.currentTime : null,
        readyState: v ? v.readyState : null,
        paused: v ? v.paused : null,
        adShowing: !!document.querySelector('.ad-showing'),
        toolbarTitle: document.title,
      };
    })()`);
    const before = await readState();
    await contentView.webContents.executeJavaScript(
      '(() => { const v = document.querySelector("video"); if (v) v.play().catch(()=>{}); })()'
    );
    await new Promise((r) => setTimeout(r, 4000));
    const after = await readState();
    const sb = await getSponsorSegments('jNQXAC9IVRw', ['sponsor', 'selfpromo', 'interaction']);
    console.log('SMOKE_RESULT', JSON.stringify({ before, after, sponsorSegments: sb.length }));
  } catch (err) {
    console.error('SMOKE_ERROR', err && err.stack ? err.stack : err);
  } finally {
    isQuitting = true;
    app.quit();
  }
}
