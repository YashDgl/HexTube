'use strict';

const { app } = require('electron');
const fs = require('node:fs');
const path = require('node:path');

const DEFAULT_CONFIG = {
  window: {
    x: null,
    y: null,
    width: 1400,
    height: 900,
    maximized: false,
  },
  adFree: true,
  sponsorBlock: {
    enabled: true,
    categories: ['sponsor', 'selfpromo', 'interaction'],
  },
  returnDislike: true,
  dearrow: {
    enabled: true,
    titleMode: 'original',
    thumbnailMode: 'original',
    toggleIcon: true,
    cleanTitles: false,
  },
  filters: {
    keywords: '',
    minDuration: 0,
    maxDuration: 0,
    minViews: 0,
    maxViews: 0,
    hideShorts: false,
    hideCommunity: false,
    hideLive: false,
    hideMix: false,
    hideShelves: false,
    hidePremium: false,
    hideSignIn: false,
    hideHistory: false,
    disableAutoRefresh: false,
    originalTitles: false,
    customSelectors: '',
  },
  appearance: {
    amoled: false,
    darkBg: '#0f0f0f',
    lightBg: '#ffffff',
    accent: '#ff0033',
    glass: false,
    hideCreate: false,
    hideCast: false,
    hideNotifications: false,
    hideMic: false,
    returnUsername: false,
  },
  player: {
    disableContinue: true,
    loop: false,
    loopCount: 0,
    volumeBoost: false,
    fineSpeed: false,
    exitFullscreenOnEnd: false,
    background: true,
    copyLinkButton: true,
    pipButton: false,
    loopButton: false,
    muteButton: false,
    ghostButton: false,
    hideAutoplay: false,
    hideCast: false,
    hideCaptions: false,
    hideArrows: false,
    hideInfoCards: false,
    hideMoreVideos: false,
    overlayOpacity: 100,
  },
  page: {
    hideSummary: false,
    hideAsk: false,
    hideMerch: false,
    hideChapters: false,
    hidePodcasts: false,
    hideJoin: false,
    hideInfoPanels: false,
    hideRelated: false,
  },
  privacy: {
    ghostMode: false,
    sanitizeLinks: true,
    shortLinks: false,
    bypassRedirects: true,
  },
  updates: {
    autoCheck: true,
  },
  series: {
    enabled: false,
  },
  search: {
    comments: true,
    channel: true,
    playlist: true,
  },
  downloads: {
    quality: 'best',
    folder: '',
  },
  downloadButton: true,
  alwaysOnTop: false,
  minimizeToTray: false,
  startWithWindows: false,
  mediaKeys: false,
  zoom: 1,
  firstRun: true,
};

let cached = null;
let configPath = null;
let saveTimer = null;

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function cloneValue(value) {
  if (Array.isArray(value)) return value.map(cloneValue);
  if (isPlainObject(value)) {
    const out = {};
    for (const [key, item] of Object.entries(value)) out[key] = cloneValue(item);
    return out;
  }
  return value;
}

function deepMerge(base, patch) {
  const out = cloneValue(base);
  if (!isPlainObject(patch)) return out;
  for (const [key, value] of Object.entries(patch)) {
    if (isPlainObject(value) && isPlainObject(out[key])) {
      out[key] = deepMerge(out[key], value);
    } else {
      out[key] = cloneValue(value);
    }
  }
  return out;
}

function getConfigPath() {
  if (!configPath) configPath = path.join(app.getPath('userData'), 'config.json');
  return configPath;
}

function asString(value, fallback = '') {
  return typeof value === 'string' ? value : fallback;
}

function asNumber(value, fallback, min, max) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(Math.max(n, min), max);
}

function section(cfg, key) {
  cfg[key] = isPlainObject(cfg[key]) ? cfg[key] : { ...DEFAULT_CONFIG[key] };
  return cfg[key];
}

function boolMap(target, defaults, keys) {
  for (const key of keys) target[key] = Boolean(target[key] === undefined ? defaults[key] : target[key]);
}

function sanitize(cfg) {
  cfg.window = isPlainObject(cfg.window) ? cfg.window : { ...DEFAULT_CONFIG.window };
  const w = cfg.window;
  w.width = Number.isFinite(w.width) ? Math.min(Math.max(Math.round(w.width), 420), 8000) : 1400;
  w.height = Number.isFinite(w.height) ? Math.min(Math.max(Math.round(w.height), 600), 8000) : 900;
  w.x = Number.isFinite(w.x) ? Math.round(w.x) : null;
  w.y = Number.isFinite(w.y) ? Math.round(w.y) : null;
  w.maximized = Boolean(w.maximized);

  cfg.adFree = Boolean(cfg.adFree);
  cfg.returnDislike = Boolean(cfg.returnDislike);
  cfg.alwaysOnTop = Boolean(cfg.alwaysOnTop);
  cfg.minimizeToTray = Boolean(cfg.minimizeToTray);
  cfg.startWithWindows = Boolean(cfg.startWithWindows);
  cfg.mediaKeys = Boolean(cfg.mediaKeys);
  cfg.firstRun = Boolean(cfg.firstRun);
  cfg.downloadButton = Boolean(cfg.downloadButton);

  const zoom = Number(cfg.zoom);
  cfg.zoom = Number.isFinite(zoom) ? Math.min(Math.max(zoom, 0.5), 2) : 1;

  cfg.sponsorBlock = isPlainObject(cfg.sponsorBlock) ? cfg.sponsorBlock : { ...DEFAULT_CONFIG.sponsorBlock };
  cfg.sponsorBlock.enabled = Boolean(cfg.sponsorBlock.enabled);
  if (!Array.isArray(cfg.sponsorBlock.categories)) {
    cfg.sponsorBlock.categories = [...DEFAULT_CONFIG.sponsorBlock.categories];
  }
  const allowed = new Set(['sponsor', 'selfpromo', 'interaction', 'intro', 'outro', 'preview', 'music_offtopic', 'filler']);
  cfg.sponsorBlock.categories = [...new Set(cfg.sponsorBlock.categories.filter((c) => allowed.has(c)))];

  cfg.downloads = isPlainObject(cfg.downloads) ? cfg.downloads : { ...DEFAULT_CONFIG.downloads };
  const qualities = new Set(['best', '2160', '1440', '1080', '720', '480', 'audio']);
  if (!qualities.has(cfg.downloads.quality)) cfg.downloads.quality = 'best';
  if (typeof cfg.downloads.folder !== 'string') cfg.downloads.folder = '';

  const dearrow = section(cfg, 'dearrow');
  dearrow.enabled = Boolean(dearrow.enabled);
  dearrow.toggleIcon = Boolean(dearrow.toggleIcon);
  dearrow.cleanTitles = Boolean(dearrow.cleanTitles);
  dearrow.titleMode = ['original', 'dearrow'].includes(dearrow.titleMode) ? dearrow.titleMode : 'original';
  dearrow.thumbnailMode = ['original', 'dearrow', 'still'].includes(dearrow.thumbnailMode)
    ? dearrow.thumbnailMode : 'original';

  const filters = section(cfg, 'filters');
  boolMap(filters, DEFAULT_CONFIG.filters, [
    'hideShorts', 'hideCommunity', 'hideLive', 'hideMix', 'hideShelves', 'hidePremium',
    'hideSignIn', 'hideHistory', 'disableAutoRefresh', 'originalTitles',
  ]);
  filters.keywords = asString(filters.keywords);
  filters.customSelectors = asString(filters.customSelectors);
  filters.minDuration = asNumber(filters.minDuration, 0, 0, 86400);
  filters.maxDuration = asNumber(filters.maxDuration, 0, 0, 86400);
  filters.minViews = asNumber(filters.minViews, 0, 0, 1e12);
  filters.maxViews = asNumber(filters.maxViews, 0, 0, 1e12);

  const appearance = section(cfg, 'appearance');
  boolMap(appearance, DEFAULT_CONFIG.appearance, [
    'amoled', 'glass', 'hideCreate', 'hideCast', 'hideNotifications', 'hideMic', 'returnUsername',
  ]);
  const color = (value, fallback) => (/^#[0-9a-f]{6}$/i.test(value) ? value : fallback);
  appearance.darkBg = color(appearance.darkBg, DEFAULT_CONFIG.appearance.darkBg);
  appearance.lightBg = color(appearance.lightBg, DEFAULT_CONFIG.appearance.lightBg);
  appearance.accent = color(appearance.accent, DEFAULT_CONFIG.appearance.accent);

  const player = section(cfg, 'player');
  boolMap(player, DEFAULT_CONFIG.player, [
    'disableContinue', 'loop', 'volumeBoost', 'fineSpeed', 'exitFullscreenOnEnd', 'background',
    'copyLinkButton', 'pipButton', 'loopButton', 'muteButton', 'ghostButton', 'hideAutoplay',
    'hideCast', 'hideCaptions', 'hideArrows', 'hideInfoCards', 'hideMoreVideos',
  ]);
  player.loopCount = asNumber(player.loopCount, 0, 0, 9999);
  player.overlayOpacity = asNumber(player.overlayOpacity, 100, 0, 100);

  const page = section(cfg, 'page');
  boolMap(page, DEFAULT_CONFIG.page, [
    'hideSummary', 'hideAsk', 'hideMerch', 'hideChapters', 'hidePodcasts', 'hideJoin',
    'hideInfoPanels', 'hideRelated',
  ]);

  const privacy = section(cfg, 'privacy');
  boolMap(privacy, DEFAULT_CONFIG.privacy, ['ghostMode', 'sanitizeLinks', 'shortLinks', 'bypassRedirects']);

  const updates = section(cfg, 'updates');
  updates.autoCheck = Boolean(updates.autoCheck);
  const series = section(cfg, 'series');
  series.enabled = Boolean(series.enabled);

  const search = section(cfg, 'search');
  boolMap(search, DEFAULT_CONFIG.search, ['comments', 'channel', 'playlist']);

  return cfg;
}

function loadConfig() {
  if (cached) return cached;
  const file = getConfigPath();
  let parsed = {};
  try {
    if (fs.existsSync(file)) {
      parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
    }
  } catch (err) {
    console.warn('[config] Could not read config, starting fresh:', err.message);
    try {
      if (fs.existsSync(file)) fs.renameSync(file, `${file}.bak`);
    } catch {}
    parsed = {};
  }
  cached = sanitize(deepMerge(DEFAULT_CONFIG, parsed));
  return cached;
}

function saveConfigNow() {
  if (!cached) return;
  const file = getConfigPath();
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const tmp = `${file}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(cached, null, 2), 'utf8');
    fs.renameSync(tmp, file);
  } catch (err) {
    console.warn('[config] Could not save config:', err.message);
  }
}

function saveConfig({ immediate = false } = {}) {
  if (immediate) {
    if (saveTimer) {
      clearTimeout(saveTimer);
      saveTimer = null;
    }
    saveConfigNow();
    return;
  }
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    saveTimer = null;
    saveConfigNow();
  }, 300);
}

function getConfig() {
  return loadConfig();
}

function setConfig(patch, opts = {}) {
  cached = sanitize(deepMerge(loadConfig(), patch));
  saveConfig(opts);
  return cached;
}

function setSetting(keyPath, value, opts = {}) {
  const cfg = loadConfig();
  const parts = String(keyPath).split('.').filter(Boolean);
  if (!parts.length) return cfg;
  let target = cfg;
  for (let i = 0; i < parts.length - 1; i += 1) {
    if (!isPlainObject(target[parts[i]])) target[parts[i]] = {};
    target = target[parts[i]];
  }
  target[parts[parts.length - 1]] = value;
  cached = sanitize(cfg);
  saveConfig(opts);
  return cached;
}

function resetConfig(opts = {}) {
  const windowState = { ...loadConfig().window };
  cached = sanitize(deepMerge(DEFAULT_CONFIG, { window: windowState }));
  saveConfig({ immediate: true, ...opts });
  return cached;
}

function flushConfig() {
  saveConfigNow();
}

function pruneToTemplate(value, template) {
  if (Array.isArray(template)) return Array.isArray(value) ? value.slice() : template.slice();
  if (isPlainObject(template)) {
    const out = {};
    for (const key of Object.keys(template)) {
      out[key] = isPlainObject(value) && key in value
        ? pruneToTemplate(value[key], template[key])
        : template[key];
    }
    return out;
  }
  if (template === null) {
    return value === null ? null : (Number.isFinite(value) ? Number(value) : null);
  }
  if (typeof template === 'string') return typeof value === 'string' ? value : template;
  if (typeof template === 'number') return Number.isFinite(Number(value)) ? Number(value) : template;
  if (typeof template === 'boolean') return typeof value === 'boolean' ? value : template;
  return template;
}

function exportConfig() {
  return JSON.stringify(pruneToTemplate(loadConfig(), DEFAULT_CONFIG), null, 2);
}

function importConfig(text) {
  let parsed;
  try {
    parsed = JSON.parse(String(text || ''));
  } catch {
    throw new Error('That file is not valid JSON.');
  }
  if (!isPlainObject(parsed)) throw new Error('That file does not contain settings.');
  const current = loadConfig();
  cached = sanitize(pruneToTemplate(parsed, DEFAULT_CONFIG));
  cached.window = { ...current.window };
  cached.firstRun = current.firstRun;
  saveConfig({ immediate: true });
  return cached;
}

function isValidSettingPath(keyPath) {
  const parts = String(keyPath || '').split('.').filter(Boolean);
  if (!parts.length || parts[0] === 'window' || parts[0] === 'firstRun') return false;
  let node = DEFAULT_CONFIG;
  for (const part of parts) {
    if (!isPlainObject(node) || !(part in node)) return false;
    node = node[part];
  }
  return true;
}

module.exports = {
  exportConfig,
  importConfig,
  isValidSettingPath,
  DEFAULT_CONFIG,
  getConfig,
  setConfig,
  setSetting,
  resetConfig,
  saveConfig,
  flushConfig,
  getConfigPath,
};
