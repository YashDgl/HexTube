'use strict';

const { ipcRenderer, webFrame, contextBridge } = require('electron');

contextBridge.exposeInMainWorld('offlineLibrary', {
  list: () => ipcRenderer.invoke('library:list'),
  play: (id) => ipcRenderer.send('library:play', id),
  remove: (id) => ipcRenderer.invoke('library:delete', id),
  openDownloads: () => ipcRenderer.send('library:openDownloads'),
  retry: () => ipcRenderer.send('library:retry'),
  onChanged: (callback) => {
    const handler = () => callback();
    ipcRenderer.on('library:changed', handler);
    return () => ipcRenderer.removeListener('library:changed', handler);
  },
});

const CATEGORY_LABELS = {
  sponsor: 'sponsor segment',
  selfpromo: 'self-promotion',
  interaction: 'interaction reminder',
  intro: 'intro',
  outro: 'outro',
  preview: 'preview',
  music_offtopic: 'non-music section',
  filler: 'filler',
};

const BASE_CSS = `
  yt-page-navigation-progress,
  tp-yt-paper-progress#progress,
  .yt-page-navigation-progress,
  #progress.ytd-page-manager {
    display: none !important;
    opacity: 0 !important;
    visibility: hidden !important;
  }

  ::-webkit-scrollbar { width: 14px; height: 14px; }
  ::-webkit-scrollbar-thumb { background: #606060; border-radius: 10px; border: 4px solid transparent; background-clip: content-box; }
  ::-webkit-scrollbar-thumb:hover { background: #909090; background-clip: content-box; }
  ::-webkit-scrollbar-track { background: transparent; }

  .ytd-desktop-ryd-pill {
    display: inline-flex; align-items: center; gap: 6px; height: 36px; padding: 0 14px;
    margin-left: 8px; border-radius: 18px; background: var(--yt-spec-badge-chip-background, rgba(255,255,255,.1));
    color: var(--yt-spec-text-primary, #f1f1f1); font-size: 1.4rem; font-weight: 500;
    font-family: Roboto, Arial, sans-serif; cursor: default; vertical-align: middle;
  }
  .ytd-desktop-ryd-pill svg { width: 20px; height: 20px; fill: currentColor; opacity: .9; }

  .ytd-desktop-toast-container {
    position: fixed; right: 24px; bottom: 24px; z-index: 2147483647;
    display: flex; flex-direction: column; gap: 8px; pointer-events: none;
    font-family: Roboto, "Segoe UI", Arial, sans-serif;
  }
  .ytd-desktop-toast {
    pointer-events: auto; display: flex; align-items: center; gap: 12px;
    min-width: 280px; max-width: 440px; padding: 12px 14px; border-radius: 10px;
    background: #212121; color: #f1f1f1; box-shadow: 0 8px 30px rgba(0,0,0,.55);
    border: 1px solid #3f3f3f; font-size: 13px; line-height: 1.35;
    animation: ytd-toast-in .22s ease-out;
  }
  .ytd-desktop-toast .icon {
    width: 22px; height: 22px; flex: none; border-radius: 50%; display: grid; place-items: center;
    background: #ff0033; color: #fff; font-size: 12px; font-weight: 700;
  }
  .ytd-desktop-toast.success .icon { background: #2ba640; }
  .ytd-desktop-toast.error .icon { background: #d93025; }
  .ytd-desktop-toast.skip .icon { background: #3ea6ff; color: #0f0f0f; }
  .ytd-desktop-toast .msg { flex: 1; }
  .ytd-desktop-toast .action {
    border: 0; background: transparent; color: #3ea6ff; font-weight: 600; font-size: 13px;
    cursor: pointer; padding: 4px 6px; border-radius: 4px; font-family: inherit;
  }
  .ytd-desktop-toast .action:hover { background: rgba(62,166,255,.12); }
  .ytd-desktop-toast .close {
    border: 0; background: transparent; color: #aaa; cursor: pointer; font-size: 16px;
    padding: 0 2px; font-family: inherit;
  }
  @keyframes ytd-toast-in { from { transform: translateY(10px); opacity: 0; } to { transform: translateY(0); opacity: 1; } }

  .ytp-progress-bar { position: relative !important; }

  #top-level-buttons-computed > button[aria-label*="Download"]:not(.ytd-desktop-download-btn),
  #actions-inner > button[aria-label*="Download"]:not(.ytd-desktop-download-btn),
  #top-level-buttons-computed > ytd-download-button-renderer,
  #actions-inner > ytd-download-button-renderer,
  ytd-download-button-renderer { display: none !important; }

  .ytd-desktop-download-btn {
    display: inline-flex !important; align-items: center !important; justify-content: center !important;
    gap: 0; flex: 0 0 auto !important; width: auto !important; height: 34px !important;
    padding: 0 10px !important; margin-left: 6px; border: 0; border-radius: 17px;
    background: var(--yt-spec-badge-chip-background, #272727);
    color: var(--yt-spec-text-primary, #f1f1f1);
    font-family: Roboto, Arial, sans-serif; font-size: 1.3rem; font-weight: 500;
    cursor: pointer; vertical-align: middle; white-space: nowrap;
  }
  .ytd-desktop-download-btn svg { display: none !important; }
  .ytd-desktop-offline-entry {
    position: relative; overflow: hidden;
    display: flex; align-items: center; gap: 22px; width: 100%; height: 40px;
    padding: 0 12px; margin: 1px 0; border: 0; border-radius: 10px;
    background: transparent; color: var(--yt-spec-text-primary, #f1f1f1);
    font-family: Roboto, Arial, sans-serif; font-size: 14px; text-align: left;
    cursor: pointer; box-sizing: border-box;
    transition: color .15s ease;
  }
  .ytd-desktop-offline-entry::before {
    content: ''; position: absolute; inset: 0; border-radius: inherit;
    background: var(--yt-spec-10-percent-layer, rgba(255,255,255,.1));
    transform: scaleX(0); transform-origin: left center;
    transition: transform .18s cubic-bezier(.2, 0, 0, 1);
    z-index: 0;
  }
  .ytd-desktop-offline-entry:hover::before { transform: scaleX(1); }
  .ytd-desktop-offline-entry > * { position: relative; z-index: 1; }
  .ytd-desktop-offline-entry svg { width: 24px; height: 24px; flex: none; fill: currentColor; }
  ytd-guide-downloads-entry-renderer { display: none !important; }
  .ytd-desktop-native-download { display: none !important; }
  .ytp-progress-bar .ytd-desktop-sponsor-marker {
    position: absolute; top: 0; bottom: 0; pointer-events: none; opacity: .55; z-index: 2;
    border-radius: 2px;
  }
  .ytd-desktop-sponsor-marker[data-category="sponsor"] { background: #00d259; }
  .ytd-desktop-sponsor-marker[data-category="selfpromo"] { background: #3ea6ff; }
  .ytd-desktop-sponsor-marker[data-category="interaction"] { background: #ffcc00; }
  .ytd-desktop-sponsor-marker[data-category="intro"] { background: #a66bff; }
  .ytd-desktop-sponsor-marker[data-category="outro"] { background: #ff7f50; }
  .ytd-desktop-sponsor-marker[data-category="preview"] { background: #00e5ff; }
  .ytd-desktop-sponsor-marker[data-category="music_offtopic"] { background: #ff5c8a; }
  .ytd-desktop-sponsor-marker[data-category="filler"] { background: #9e9e9e; }

  .ytd-desktop-dearrow-toggle {
    display: inline-flex; align-items: center; justify-content: center;
    width: 26px; height: 26px; margin-left: 10px; border-radius: 50%;
    border: 1px solid #404040; background: #212121; color: #ddd;
    font-size: 13px; font-weight: 700; cursor: pointer; vertical-align: middle;
    font-family: Roboto, Arial, sans-serif;
  }
  .ytd-desktop-dearrow-toggle:hover { background: #303030; }
`;

const AD_CSS = `
  #masthead-ad,
  ytd-ad-slot-renderer,
  yt-ad-slot-renderer,
  .ytAdSlotViewModelHost,
  .ytAdBadgeViewModelHost,
  ytd-in-feed-ad-layout-renderer,
  ytd-promoted-sparkles-web-renderer,
  ytd-promoted-video-renderer,
  ytd-display-ad-renderer,
  ytd-banner-promo-renderer,
  ytd-statement-banner-renderer,
  ytd-primetime-promo-renderer,
  ytd-brand-video-shelf-renderer,
  ytd-compact-promoted-video-renderer,
  ytd-mealbar-promo-renderer,
  ytd-action-companion-ad-renderer,
  ytd-engagement-panel-section-list-renderer[target-id="engagement-panel-ads"],
  #player-ads,
  #panels-full-bleed-container ytd-ad-slot-renderer,
  .video-ads.ytp-ad-module,
  .ytp-ad-overlay-container,
  .ytp-ad-overlay-slot,
  .ytp-ad-text-overlay,
  .ytp-ad-image-overlay,
  .ytp-ad-progress-list,
  .ytp-ad-player-overlay,
  .ytp-ad-player-overlay-layout,
  .ytp-ad-badge,
  .ytp-ad-simple-ad-badge,
  .ytp-ad-duration-remaining,
  .ytp-ad-skip-button-container,
  .ytp-ad-info-dialog,
  .ytp-ad-feedback-dialog,
  .ytp-visit-advertiser-link { display: none !important; }

  ytd-rich-item-renderer:has(ytd-ad-slot-renderer) { display: none !important; }
`;

const WATCH_CHROME_CSS = `
  html[data-ytd-watch] #masthead-container,
  html[data-ytd-watch] ytd-masthead,
  html[data-ytd-watch] yt-masthead-container,
  html[data-ytd-watch] #yt-masthead-container { display: none !important; }
  html[data-ytd-watch],
  html[data-ytd-watch] body,
  html[data-ytd-watch] ytd-app,
  html[data-ytd-watch] ytd-watch-flexy {
    --ytd-masthead-height: 0px !important;
    --ytd-toolbar-height: 0px !important;
  }
  html[data-ytd-watch] #page-manager { margin-top: 0 !important; }
`;

let settings = {
  adFree: true,
  sponsorBlock: { enabled: true, categories: ['sponsor', 'selfpromo', 'interaction'] },
  returnDislike: true,
  dearrow: { enabled: false, titleMode: 'original', thumbnailMode: 'original', toggleIcon: true, cleanTitles: false },
  filters: {},
  appearance: {},
  player: {},
  page: {},
  privacy: {},
  series: { enabled: false },
  downloadButton: true,
};

let baseCssKey = null;
let adCssKey = null;
let watchCssKey = null;
let toastRoot = null;
let currentVideoId = null;
let sponsorSegments = [];
let sponsorToken = 0;
let sponsorKey = '';
let rydData = null;
let rydToken = 0;
let lastSponsorTime = -1;
let lastHref = location.href;
let adRateBackup = null;
let adMuteBackup = null;
let adTimer = null;
let featureCssKey = null;
let featureCssSignature = '';
let dearrowData = null;
let dearrowToken = 0;
let dearrowKey = '';
let dearrowShowOriginal = false;
let loopPlays = 0;
let loopVideoElement = null;
let feedFilterTimer = 0;
let skippedSponsors = new Set();
let navTimer = null;
let keepTimer = null;
let ready = false;

/* Runs in YouTube's own JavaScript context before the page scripts. YouTube
   decides whether to schedule a pre-roll from the player response, so removing
   the ad metadata here prevents the ad from starting instead of racing it. */
function pageAdBlockMainWorld() {
  if (window.__ytdAdblock && window.__ytdAdblock.installed) return;

  const state = { installed: true, stripped: 0 };
  window.__ytdAdblock = state;

  const enabled = () => window.__ytdAdFree !== false;
  const playerApi = /\/youtubei\/v1\/(?:player|reel\/reel_item_watch|reel\/reel_watch_sequence)(?:[?#]|$)/;
  const adKeys = ['adPlacements', 'playerAds', 'adSlots'];

  const clearArray = (holder, key) => {
    if (!holder || typeof holder !== 'object') return false;
    const value = holder[key];
    if (Array.isArray(value)) {
      if (!value.length) return false;
      value.length = 0;
      return true;
    }
    if (value && typeof value === 'object') {
      holder[key] = [];
      return true;
    }
    return false;
  };

  const strip = (value) => {
    if (!enabled() || !value || typeof value !== 'object') return value;
    let changed = false;
    try {
      for (const key of adKeys) changed = clearArray(value, key) || changed;
      const messages = value.auxiliaryUi && value.auxiliaryUi.messageRenderers;
      if (messages && messages.enforcementMessageViewModel) {
        delete messages.enforcementMessageViewModel;
        changed = true;
      }
      if (value.playerResponse) changed = strip(value.playerResponse) || changed;
      if (value.args && value.args.raw_player_response) {
        changed = strip(value.args.raw_player_response) || changed;
      }
    } catch {}
    if (changed) state.stripped += 1;
    return value;
  };

  const looksLikePlayerJson = (text) => typeof text === 'string'
    && (text.indexOf('adPlacements') !== -1
      || text.indexOf('playerAds') !== -1
      || text.indexOf('adSlots') !== -1);

  try {
    const parse = JSON.parse;
    JSON.parse = function (text, reviver) {
      const result = parse.call(this, text, reviver);
      try {
        if (looksLikePlayerJson(text)) strip(result);
      } catch {}
      return result;
    };
  } catch {}

  try {
    const responseJson = Response.prototype.json;
    Response.prototype.json = function () {
      const promise = responseJson.apply(this, arguments);
      try {
        if (playerApi.test(this.url || '')) return promise.then((data) => strip(data));
      } catch {}
      return promise;
    };
  } catch {}

  try {
    const open = XMLHttpRequest.prototype.open;
    XMLHttpRequest.prototype.open = function (method, url) {
      try { this.__ytdAdUrl = String(url || ''); } catch {}
      return open.apply(this, arguments);
    };
  } catch {}

  try {
    const textDescriptor = Object.getOwnPropertyDescriptor(XMLHttpRequest.prototype, 'responseText');
    if (textDescriptor && textDescriptor.get) {
      Object.defineProperty(XMLHttpRequest.prototype, 'responseText', {
        configurable: true,
        get() {
          const text = textDescriptor.get.call(this);
          try {
            if (this.__ytdAdUrl && playerApi.test(this.__ytdAdUrl) && looksLikePlayerJson(text)) {
              return JSON.stringify(strip(JSON.parse(text)));
            }
          } catch {}
          return text;
        },
      });
    }
  } catch {}

  try {
    const responseDescriptor = Object.getOwnPropertyDescriptor(XMLHttpRequest.prototype, 'response');
    if (responseDescriptor && responseDescriptor.get) {
      Object.defineProperty(XMLHttpRequest.prototype, 'response', {
        configurable: true,
        get() {
          const value = responseDescriptor.get.call(this);
          try {
            if (this.__ytdAdUrl && playerApi.test(this.__ytdAdUrl)) strip(value);
          } catch {}
          return value;
        },
      });
    }
  } catch {}

  try {
    let initial = null;
    Object.defineProperty(window, 'ytInitialPlayerResponse', {
      configurable: true,
      get() { return initial; },
      set(value) { initial = strip(value); },
    });
  } catch {}

  setInterval(() => {
    try {
      if (window.ytInitialPlayerResponse) strip(window.ytInitialPlayerResponse);
      if (window.ytplayer && window.ytplayer.config && window.ytplayer.config.args) {
        strip(window.ytplayer.config.args.raw_player_response);
      }
    } catch {}
  }, 500);
}

function setPageAdFree(enabled) {
  try {
    webFrame
      .executeJavaScript(`window.__ytdAdFree = ${enabled ? 'true' : 'false'};`)
      .catch(() => {});
  } catch {}
}

let coreListenersRegistered = false;

function registerCoreListeners() {
  if (coreListenersRegistered) return;
  coreListenersRegistered = true;
  ipcRenderer.on('settings:update', (event, next) => {
    settings = next || settings;
    applyAdCss();
    applyFeatureCss();
    setPageAdFree(settings.adFree);
    onSettingsChanged();
    applyDeArrow();
  });
  ipcRenderer.on('toast', (event, data) => {
    if (!data) return;
    const action = data.action
      ? {
          label: data.action.label || 'Open',
          onAction: () => ipcRenderer.send('toast:action', data.action.action),
        }
      : null;
    showToast(data.message, data.type, action);
  });
  ipcRenderer.on('player:command', (event, command) => playerCommand(command));
}

if (location.protocol !== 'file:') {
  try {
    webFrame
      .executeJavaScript(`(${pageAdBlockMainWorld.toString()})();`)
      .catch(() => {});
  } catch {}
  init().catch(() => {});
}

registerCoreListeners();

async function init() {
  installCss();
  try {
    settings = await ipcRenderer.invoke('settings:public');
  } catch {}
  sponsorKey = JSON.stringify(settings.sponsorBlock);
  dearrowKey = JSON.stringify(settings.dearrow);
  applyAdCss();
  applyFeatureCss();
  setPageAdFree(settings.adFree);

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', onDomReady, { once: true });
  } else {
    onDomReady();
  }
}

function installCss() {
  try {
    if (!baseCssKey) baseCssKey = webFrame.insertCSS(BASE_CSS);
    if (!watchCssKey) watchCssKey = webFrame.insertCSS(WATCH_CHROME_CSS);
  } catch {
    // Style element fallback (works on most YouTube builds).
    try {
      const style = document.createElement('style');
      style.textContent = BASE_CSS;
      (document.head || document.documentElement).appendChild(style);
    } catch {}
  }
}

function applyAdCss() {
  try {
    if (settings.adFree) {
      if (!adCssKey) adCssKey = webFrame.insertCSS(AD_CSS);
    } else if (adCssKey) {
      webFrame.removeInsertedCSS(adCssKey);
      adCssKey = null;
    }
  } catch {}
}

function onDomReady() {
  if (ready) return;
  ready = true;
  applyWatchChrome();
  ensureToastRoot();
  startAdSkipper();
  startNavigationWatcher();
  keepTimer = setInterval(keepInjected, 4000);
  onNavigate(true);
}

function startNavigationWatcher() {
  const handler = () => onNavigate();
  document.addEventListener('yt-navigate-finish', handler, true);
  window.addEventListener('popstate', handler, true);
  navTimer = setInterval(() => {
    if (location.href !== lastHref) onNavigate();
  }, 700);
}

function applyWatchChrome() {
  try {
    const onWatch = location.pathname === '/watch';
    document.documentElement.toggleAttribute('data-ytd-watch', onWatch);
  } catch {}
}

function onNavigate(force = false) {
  lastHref = location.href;
  applyWatchChrome();
  const id = getVideoId(location.href);
  if (id !== currentVideoId || force) {
    currentVideoId = id;
    sponsorSegments = [];
    sponsorToken += 1;
    rydData = null;
    rydToken += 1;
    lastSponsorTime = -1;
    loopPlays = 0;
    skippedSponsors = new Set();
    dearrowData = null;
    dearrowShowOriginal = false;
    dearrowCache.clear();
    removeRyd();
    if (id) {
      setTimeout(() => {
        if (currentVideoId !== id) return;
        fetchSponsor(id);
        fetchRyd(id);
        fetchDeArrow(id);
      }, 1500);
    }
  }
}

function getVideoId(url) {
  try {
    const u = new URL(url);
    if (u.hostname === 'youtu.be') return u.pathname.split('/').filter(Boolean)[0] || null;
    if (u.pathname === '/watch') return u.searchParams.get('v');
    const parts = u.pathname.split('/').filter(Boolean);
    if (['shorts', 'live', 'embed'].includes(parts[0])) return parts[1] || null;
  } catch {}
  return null;
}

function getVideo() {
  return (
    document.querySelector('#movie_player video.html5-main-video')
    || document.querySelector('video.html5-main-video')
    || document.querySelector('#movie_player video')
    || document.querySelector('video')
  );
}

/* -------------------------------------------------------------------------- */
/* Ads                                                                        */
/* -------------------------------------------------------------------------- */

function startAdSkipper() {
  if (adTimer) clearInterval(adTimer);
  adTimer = setInterval(() => {
    if (!settings.adFree) {
      restoreAdState();
      return;
    }
    const player = document.querySelector('#movie_player');
    if (!player) return;
    const isAd = player.classList.contains('ad-showing')
      || Boolean(document.querySelector('#movie_player.ad-showing'));
    if (isAd) {
      const skip = player.querySelector(
        '.ytp-ad-skip-button, .ytp-ad-skip-button-modern, .ytp-skip-ad-button, ' +
        'button.ytp-ad-skip-button, .ytp-ad-skip-button-container button, ' +
        '.ytp-ad-skip-button-slot button'
      );
      if (skip) {
        try { skip.click(); } catch {}
      }
      const video = player.querySelector('video');
      if (video) {
        if (adRateBackup == null) adRateBackup = video.playbackRate || 1;
        if (adMuteBackup == null) adMuteBackup = Boolean(video.muted);
        try { video.muted = true; } catch {}
        try {
          if (video.playbackRate < 16) video.playbackRate = 16;
        } catch {}
        if (Number.isFinite(video.duration) && video.duration > 0.5) {
          try {
            if (video.duration - video.currentTime > 0.1) {
              video.currentTime = Math.max(0, video.duration - 0.05);
            }
          } catch {}
        }
        if (video.paused) video.play().catch(() => {});
      }
      player.querySelectorAll(
        '.ytp-ad-overlay-container, .ytp-ad-overlay-slot, .ytp-ad-text-overlay, ' +
        '.ytp-ad-image-overlay, .ytp-ad-progress-list, .ytp-ad-player-overlay, ' +
        '.ytp-ad-player-overlay-layout'
      ).forEach((el) => el.remove());
    } else {
      restoreAdState();
    }

    const enforcement = document.querySelector('ytd-enforcement-message-view-model');
    if (enforcement) {
      const overlay = enforcement.closest('tp-yt-paper-dialog, ytd-popup-container, #error-screen');
      if (overlay) overlay.remove();
      else enforcement.remove();
      const video = getVideo();
      if (video && video.paused) video.play().catch(() => {});
    }
  }, 150);
}

function restoreAdState() {
  if (adRateBackup != null) {
    const video = getVideo();
    if (video) {
      try { video.playbackRate = adRateBackup; } catch {}
    }
    adRateBackup = null;
  }
  if (adMuteBackup != null) {
    const video = getVideo();
    if (video) {
      try { video.muted = adMuteBackup; } catch {}
    }
    adMuteBackup = null;
  }
}

/* -------------------------------------------------------------------------- */
/* SponsorBlock                                                               */
/* -------------------------------------------------------------------------- */

async function fetchSponsor(id) {
  if (!settings.sponsorBlock.enabled) return;
  const token = ++sponsorToken;
  try {
    const segments = await ipcRenderer.invoke(
      'extras:sponsorblock',
      id,
      settings.sponsorBlock.categories
    );
    if (token !== sponsorToken || currentVideoId !== id) return;
    sponsorSegments = Array.isArray(segments) ? segments : [];
    lastSponsorTime = -1;
    skippedSponsors = new Set();
    renderSponsorMarkers();
  } catch {
    sponsorSegments = [];
  }
}

function checkSponsor() {
  if (!settings.sponsorBlock.enabled || !sponsorSegments.length) return;
  const video = getVideo();
  if (!video || video.paused) return;
  const time = video.currentTime;
  if (!Number.isFinite(time)) return;

  if (lastSponsorTime < 0) {
    lastSponsorTime = time;
    return;
  }
  const previous = lastSponsorTime;
  lastSponsorTime = time;

  if (time < previous - 1) {
    lastSponsorTime = -1;
    return;
  }

  for (const segment of sponsorSegments) {
    const key = `${segment.start}-${segment.end}`;
    if (skippedSponsors.has(key)) continue;
    if (time >= segment.start && time < segment.end) {
      const duration = Number.isFinite(video.duration) ? video.duration : segment.end;
      const target = Math.min(duration, segment.end + 0.05);
      try {
        video.currentTime = target;
      } catch {
        continue;
      }
      lastSponsorTime = target;
      skippedSponsors.add(key);
      showToast(`Skipped ${CATEGORY_LABELS[segment.category] || 'sponsor segment'}`, 'skip', {
        label: 'Undo',
        onAction: () => {
          try {
            skippedSponsors.add(key);
            video.currentTime = segment.start;
            lastSponsorTime = segment.start;
          } catch {}
        },
      });
      break;
    }
  }
}

setInterval(checkSponsor, 500);

/* -------------------------------------------------------------------------- */
/* Return YouTube Dislike                                                     */
/* -------------------------------------------------------------------------- */

async function fetchRyd(id) {
  if (!settings.returnDislike) return;
  const token = ++rydToken;
  try {
    const data = await ipcRenderer.invoke('extras:dislikes', id);
    if (token !== rydToken || currentVideoId !== id || !data) return;
    rydData = data;
    injectRyd();
  } catch {}
}

function injectRyd() {
  if (!settings.returnDislike || !rydData) return;
  if (location.pathname.startsWith('/shorts')) return;
  const group = document.querySelector('#top-level-buttons-computed, #actions-inner');
  if (!group) return;
  let pill = group.querySelector('.ytd-desktop-ryd-pill');
  if (!pill) {
    pill = document.createElement('div');
    pill.className = 'ytd-desktop-ryd-pill';
    pill.title = 'Dislikes from Return YouTube Dislike';
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('width', '20');
    svg.setAttribute('height', '20');
    svg.setAttribute('aria-hidden', 'true');
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('d', 'M15 3H6c-.83 0-1.54.5-1.84 1.22l-3.02 7.05c-.09.23-.14.47-.14.73v2c0 1.1.9 2 2 2h6.31l-.95 4.57-.03.32c0 .41.17.79.44 1.06L9.83 23l6.58-6.59c.37-.36.59-.86.59-1.41V5c0-1.1-.9-2-2-2zm4 0v12h4V3h-4z');
    svg.appendChild(path);
    const countEl = document.createElement('span');
    countEl.className = 'count';
    pill.append(svg, countEl);
    group.appendChild(pill);
  }
  const count = pill.querySelector('.count');
  if (count) count.textContent = formatCount(rydData.dislikes);
}

function removeRyd() {
  document.querySelectorAll('.ytd-desktop-ryd-pill').forEach((el) => el.remove());
}

function formatCount(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return '';
  if (Math.abs(n) < 1000) return String(Math.round(n));
  try {
    return new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 }).format(n);
  } catch {
    return String(Math.round(n));
  }
}

/* -------------------------------------------------------------------------- */
/* SponsorBlock seekbar markers                                                */
/* -------------------------------------------------------------------------- */

let lastMarkerSignature = '';

function renderSponsorMarkers() {
  const bar = document.querySelector('#movie_player .ytp-progress-bar');
  if (!bar) return;
  const signature = `${settings.sponsorBlock.enabled ? '1' : '0'}:${sponsorSegments.length}:${sponsorSegments.map((s) => `${s.start}-${s.end}`).join(',')}`;
  if (signature === lastMarkerSignature && bar.querySelector('.ytd-desktop-sponsor-marker')) return;
  lastMarkerSignature = signature;
  bar.querySelectorAll('.ytd-desktop-sponsor-marker').forEach((el) => el.remove());
  if (!settings.sponsorBlock.enabled || !sponsorSegments.length) return;
  const video = getVideo();
  const duration = video && Number.isFinite(video.duration) ? video.duration : 0;
  if (!duration) return;
  for (const segment of sponsorSegments) {
    const start = Number(segment.start);
    const end = Number(segment.end);
    if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) continue;
    const marker = document.createElement('div');
    marker.className = 'ytd-desktop-sponsor-marker';
    marker.dataset.category = String(segment.category || 'sponsor');
    marker.style.left = `${Math.max(0, (start / duration) * 100)}%`;
    marker.style.width = `${Math.min(100, ((end - start) / duration) * 100)}%`;
    bar.appendChild(marker);
  }
}

/* -------------------------------------------------------------------------- */
/* DeArrow                                                                    */
/* -------------------------------------------------------------------------- */

const dearrowCache = new Map();
const dearrowPending = new Map();
const CARD_SELECTOR = 'ytd-video-renderer, ytd-compact-video-renderer, ytd-rich-grid-media, '
  + 'ytd-grid-video-renderer, ytd-playlist-video-renderer';

function cleanTitle(text) {
  let out = String(text || '').trim();
  if (settings.dearrow && settings.dearrow.cleanTitles) {
    if (out.length > 12 && out === out.toUpperCase()) {
      out = out.toLowerCase().replace(/(^|\s)\S/g, (c) => c.toUpperCase());
    }
    out = out.replace(/([!?.,])\1{2,}/g, '$1$1');
    out = out.replace(/([\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}])(\s*\1){2,}/gu, '$1');
    out = out.replace(/\s{2,}/g, ' ').trim();
  }
  return out;
}

function videoIdFromCard(card) {
  const link = card.querySelector('a[href*="watch?v="], a[href*="/shorts/"], a[href*="/live/"]');
  if (!link) return null;
  try {
    const url = new URL(link.href, location.href);
    return getVideoId(url.href);
  } catch {
    return getVideoId(link.href);
  }
}

function dearrowNeedsData() {
  const d = settings.dearrow || {};
  return Boolean(d.enabled)
    && (d.titleMode === 'dearrow' || d.thumbnailMode === 'dearrow' || d.thumbnailMode === 'still');
}

async function fetchDeArrow(id) {
  if (!id || !dearrowNeedsData()) return;
  if (dearrowCache.has(id) || dearrowPending.has(id)) return;
  dearrowPending.set(id, true);
  try {
    const data = await ipcRenderer.invoke('extras:dearrow', id);
    dearrowCache.set(id, data && typeof data === 'object' ? data : {});
    applyDeArrow();
  } catch {
    dearrowCache.set(id, {});
  } finally {
    dearrowPending.delete(id);
  }
}

function dearrowTitleFor(id, original) {
  const data = dearrowCache.get(id);
  const useDeArrow = settings.dearrow && settings.dearrow.titleMode === 'dearrow'
    && data && data.title;
  if (useDeArrow && !dearrowShowOriginal) return cleanTitle(data.title);
  return cleanTitle(original);
}

function dearrowThumbFor(id, original) {
  const data = dearrowCache.get(id);
  if (!settings.dearrow || !data) return original;
  const mode = settings.dearrow.thumbnailMode;
  if (mode === 'original' || dearrowShowOriginal) return original;
  let time = null;
  if (mode === 'dearrow' && data.thumbnail != null) time = data.thumbnail;
  else if (mode === 'still' && Number.isFinite(data.randomTime)) time = data.randomTime;
  if (time == null || !Number.isFinite(time)) return original;
  return `https://dearrow-thumb.ajay.app/api/v1/getThumbnail?videoID=${encodeURIComponent(id)}`
    + `&time=${Math.max(0, Math.round(time))}`;
}

function applyDeArrow() {
  const enabled = Boolean(settings.dearrow && settings.dearrow.enabled);
  if (!enabled && !(settings.dearrow && settings.dearrow.cleanTitles)) {
    document.querySelectorAll('.ytd-desktop-dearrow-toggle').forEach((el) => el.remove());
    return;
  }
  const cards = document.querySelectorAll(CARD_SELECTOR);
  let fetched = 0;
  for (const card of cards) {
    if (card.closest('ytd-ad-slot-renderer, ytd-in-feed-ad-layout-renderer')) continue;
    let id = card.dataset.ytdDearrowId;
    if (!id) {
      id = videoIdFromCard(card) || '';
      card.dataset.ytdDearrowId = id;
      const titleNode = card.querySelector('#video-title, #video-title-link, #title, h3');
      if (titleNode) card.dataset.ytdOriginalTitle = titleNode.textContent.trim();
      const img = card.querySelector('ytd-thumbnail img, yt-img-shadow img');
      if (img && img.src) card.dataset.ytdOriginalThumb = img.src;
    }
    if (!id) continue;
    if (dearrowNeedsData() && !dearrowCache.has(id) && fetched < 12) {
      fetched += 1;
      fetchDeArrow(id);
    }

    const titleNode = card.querySelector('#video-title, #video-title-link, #title, h3');
    if (titleNode) {
      const original = card.dataset.ytdOriginalTitle || '';
      const next = enabled ? dearrowTitleFor(id, original) : cleanTitle(original);
      if (titleNode.textContent !== next) titleNode.textContent = next;
    }
    const img = card.querySelector('ytd-thumbnail img, yt-img-shadow img');
    if (img && card.dataset.ytdOriginalThumb) {
      const next = enabled ? dearrowThumbFor(id, card.dataset.ytdOriginalThumb) : card.dataset.ytdOriginalThumb;
      if (img.src !== next && next) img.src = next;
    }
  }

  const playerTitle = document.querySelector('ytd-watch-metadata #title h1, #title h1, ytd-watch-info-text #title');
  if (playerTitle) {
    if (!playerTitle.dataset.ytdOriginalTitle) {
      playerTitle.dataset.ytdOriginalTitle = playerTitle.textContent.trim();
    }
    const original = playerTitle.dataset.ytdOriginalTitle;
    const next = enabled && currentVideoId
      ? dearrowTitleFor(currentVideoId, original)
      : cleanTitle(original);
    if (playerTitle.textContent !== next) playerTitle.textContent = next;
    if (dearrowNeedsData() && currentVideoId) fetchDeArrow(currentVideoId);
    if (dearrowNeedsData() && settings.dearrow.toggleIcon && !document.querySelector('.ytd-desktop-dearrow-toggle')) {
      const button = document.createElement('button');
      button.className = 'ytd-desktop-dearrow-toggle';
      button.type = 'button';
      button.title = 'Show original / DeArrow title';
      button.textContent = 'D';
      button.addEventListener('click', () => {
        dearrowShowOriginal = !dearrowShowOriginal;
        applyDeArrow();
      });
      playerTitle.parentElement.appendChild(button);
    }
  }
  if (!dearrowNeedsData() || !settings.dearrow || !settings.dearrow.toggleIcon) {
    document.querySelectorAll('.ytd-desktop-dearrow-toggle').forEach((el) => el.remove());
  }
}

/* -------------------------------------------------------------------------- */
/* Feed filters and feature CSS                                                */
/* -------------------------------------------------------------------------- */

function parseDuration(text) {
  const parts = String(text || '').trim().split(':').map((p) => Number(p));
  if (parts.some((n) => !Number.isFinite(n))) return 0;
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  return 0;
}

function parseViews(text) {
  const match = String(text || '').replace(/,/g, '').match(/([\d.]+)\s*([KMB]?)/i);
  if (!match) return 0;
  const multiplier = { k: 1e3, m: 1e6, b: 1e9 }[match[2].toLowerCase()] || 1;
  return Number(match[1]) * multiplier;
}

function applyFeedFilters() {
  const f = settings.filters || {};
  const keywords = String(f.keywords || '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
  const minDuration = Number(f.minDuration) || 0;
  const maxDuration = Number(f.maxDuration) || 0;
  const minViews = Number(f.minViews) || 0;
  const maxViews = Number(f.maxViews) || 0;
  const hideLive = Boolean(f.hideLive);
  const active = keywords.length || minDuration || maxDuration || minViews || maxViews || hideLive;
  document.querySelectorAll('[data-ytd-filtered]').forEach((card) => {
    card.style.removeProperty('display');
    delete card.dataset.ytdFiltered;
  });
  if (!active) return;

  const cards = document.querySelectorAll(
    'ytd-rich-item-renderer, ytd-video-renderer, ytd-compact-video-renderer, ytd-grid-video-renderer'
  );
  for (const card of cards) {
    let hide = false;
    const title = card.querySelector('#video-title, #video-title-link, h3')?.textContent || '';
    if (keywords.some((word) => title.toLowerCase().includes(word))) hide = true;
    if (!hide && (minDuration || maxDuration)) {
      const badge = card.querySelector('.ytd-thumbnail-overlay-time-status-renderer, .time-status, span[aria-label*="minutes"], span[aria-label*="seconds"]');
      const seconds = parseDuration(badge?.textContent || badge?.getAttribute('aria-label') || '');
      if (seconds) {
        if (minDuration && seconds < minDuration) hide = true;
        if (maxDuration && seconds > maxDuration) hide = true;
      }
    }
    if (!hide && (minViews || maxViews)) {
      const meta = card.querySelector('#metadata-line, .video-info-metadata, ytd-video-meta-block');
      const views = parseViews(meta?.textContent || '');
      if (views) {
        if (minViews && views < minViews) hide = true;
        if (maxViews && views > maxViews) hide = true;
      }
    }
    if (!hide && hideLive) {
      const badge = card.querySelector('[aria-label*="LIVE"], .ytd-badge-inline-view-model');
      if (badge && /live/i.test(`${badge.textContent || ''} ${badge.getAttribute('aria-label') || ''}`)) hide = true;
    }
    if (hide) {
      card.style.setProperty('display', 'none', 'important');
      card.dataset.ytdFiltered = '1';
    } else if (card.dataset.ytdFiltered) {
      card.style.removeProperty('display');
      delete card.dataset.ytdFiltered;
    }
  }
}

function buildFeatureCss() {
  const f = settings.filters || {};
  const p = settings.player || {};
  const page = settings.page || {};
  const a = settings.appearance || {};
  const rules = [];
  const add = (condition, css) => { if (condition) rules.push(css); };

  add(f.hideShorts, 'ytd-rich-shelf-renderer[is-shorts], ytd-reel-shelf-renderer, ytd-shorts, ytd-shorts-lockup-view-model, ytd-inline-player-lockup-view-model { display: none !important; }');
  add(f.hideCommunity, 'ytd-post-renderer, ytd-rich-item-renderer:has(ytd-post-renderer) { display: none !important; }');
  add(f.hideMix, 'ytd-playlist-renderer, ytd-lockup-collection-item-view-model:has([aria-label*="Mix"]) { display: none !important; }');
  add(f.hideShelves, 'ytd-rich-shelf-renderer, ytd-horizontal-card-list-renderer { display: none !important; }');
  add(f.hidePremium, 'ytd-premium-upgrade-for-you-renderer, ytd-get-premium-promo-renderer, .ytp-premium-button { display: none !important; }');
  add(f.hideSignIn, 'ytd-inline-sign-in-renderer, ytd-signin-promo-renderer { display: none !important; }');
  add(f.hideHistory, 'ytd-rich-section-renderer:has(ytd-feed-tabbed-header-renderer) { display: none !important; }');
  add(f.disableAutoRefresh, '.ytd-feed-refresh-button, ytd-feed-navigation-button-renderer { display: none !important; }');

  add(p.disableContinue, '.ytp-autonav-endscreen-countdown-container, button.ytp-autonav-endscreen-upnext-button, .ytp-autonav-endscreen-next-up-next-container { display: none !important; }');
  add(p.hideAutoplay, '.ytp-autonav-toggle-button-container { display: none !important; }');
  add(p.hideCast, '.ytp-cast-button { display: none !important; }');
  add(p.hideCaptions, '.ytp-subtitles-button { display: none !important; }');
  add(p.hideArrows, '.ytp-prev-button, .ytp-next-button { display: none !important; }');
  add(p.hideInfoCards, '.ytp-cards-teaser, .ytp-in-show-player { display: none !important; }');
  add(p.hideMoreVideos, '.ytp-endscreen-content, .ytp-endscreen { display: none !important; }');
  if (Number.isFinite(Number(p.overlayOpacity)) && Number(p.overlayOpacity) < 100) {
    rules.push(`.ytp-gradient-top, .ytp-gradient-bottom { opacity: ${Number(p.overlayOpacity) / 100} !important; }`);
  }

  add(page.hideSummary, 'ytd-ai-summary, .mediafeed-ai-summary, ytd-ask-panel-renderer { display: none !important; }');
  add(page.hideMerch, 'ytd-merch-shelf-renderer, ytd-merch-and-attributes-section-renderer { display: none !important; }');
  add(page.hideChapters, 'ytd-macro-markers-list-renderer, ytd-chapter-segmented-progress-bar-view-model { display: none !important; }');
  add(page.hidePodcasts, 'ytd-podcast-toast-renderer, ytd-course-shelf-renderer { display: none !important; }');
  add(page.hideJoin, '#join-button, ytd-join-button-renderer { display: none !important; }');
  add(page.hideInfoPanels, 'ytd-engagement-panel-section-list-renderer, .ytd-info-panel-container { display: none !important; }');
  add(page.hideRelated, '#related.ytd-watch-flexy { display: none !important; }');

  if (a.amoled) {
    rules.push('html { --yt-spec-base-background: #000 !important; --yt-spec-raised-background: #000 !important; }'
      + 'body, ytd-app { background: #000 !important; }');
  }
  if (a.darkBg && /^#[0-9a-f]{6}$/i.test(a.darkBg)) {
    rules.push(`html[data-ytd-custom-dark="on"] body, html[data-ytd-custom-dark="on"] ytd-app { background: ${a.darkBg} !important; }`);
  }
  if (a.lightBg && /^#[0-9a-f]{6}$/i.test(a.lightBg)) {
    rules.push(`html[data-ytd-custom-light="on"] body { background: ${a.lightBg} !important; }`);
  }
  if (a.accent && /^#[0-9a-f]{6}$/i.test(a.accent)) {
    rules.push(`html { --ytd-accent: ${a.accent} !important; --yt-spec-brand-button-background: ${a.accent} !important; }`);
  }
  add(a.hideCreate, 'ytd-topbar-menu-button-renderer:has([aria-label*="Create"]), #create-button, [aria-label*="Create"] { display: none !important; }');
  add(a.hideCast, '#masthead-container [aria-label*="Cast"] { display: none !important; }');
  add(a.hideNotifications, '#masthead-container [aria-label*="Notifications"], ytd-notification-topbar-button-renderer { display: none !important; }');
  add(a.hideMic, '#masthead-container [aria-label*="Microphone"], #masthead-container [aria-label*="voice"] { display: none !important; }');
  add(f.originalTitles, 'ytd-video-renderer #video-title yt-formatted-string:has(.yt-formatted-string[aria-label*="translat"]) { display: inline !important; }');
  if (a.glass) {
    rules.push('tp-yt-paper-dialog, ytd-popup-container tp-yt-paper-dialog, .ytp-popup { backdrop-filter: blur(14px) !important; background: rgba(20,20,20,.78) !important; }');
  }

  const custom = String(f.customSelectors || '').split('\n').map((s) => s.trim()).filter(Boolean);
  for (const selector of custom.slice(0, 60)) {
    if (!/^[A-Za-z0-9_#:.\[\]="'*()>,+\-\s]+$/.test(selector)) continue;
    rules.push(`${selector} { display: none !important; }`);
  }
  return rules.join('\n');
}

function applyFeatureCss() {
  const css = buildFeatureCss();
  const a = settings.appearance || {};
  try {
    document.documentElement.dataset.ytdCustomDark = a.darkBg && !a.amoled ? 'on' : '';
    document.documentElement.dataset.ytdCustomLight = a.lightBg && a.amoled ? 'on' : '';
    if (a.accent) document.documentElement.style.setProperty('--ytd-accent', a.accent);
  } catch {}
  if (css === featureCssSignature) return;
  if (featureCssKey) {
    try { webFrame.removeInsertedCSS(featureCssKey); } catch {}
    featureCssKey = null;
  }
  featureCssSignature = css;
  if (css) {
    try { featureCssKey = webFrame.insertCSS(css); } catch {}
  }
}

/* -------------------------------------------------------------------------- */
/* Player behavior                                                             */
/* -------------------------------------------------------------------------- */

function applyPlayerBehavior() {
  const p = settings.player || {};
  const video = getVideo();
  if (!video) return;
  if (!video.dataset.ytdLoopBound) {
    video.dataset.ytdLoopBound = '1';
    video.addEventListener('ended', () => {
      const current = settings.player || {};
      if (current.loop && (Number(current.loopCount) === 0 || loopPlays < Number(current.loopCount))) {
        loopPlays += 1;
        try {
          video.currentTime = 0;
          video.play().catch(() => {});
        } catch {}
      } else if (current.exitFullscreenOnEnd && document.fullscreenElement) {
        document.exitFullscreen().catch(() => {});
      }
    });
  }
  if (video !== loopVideoElement) {
    loopVideoElement = video;
    loopPlays = 0;
  }
  if (!document.documentElement.dataset.ytdSpeedBound) {
    document.documentElement.dataset.ytdSpeedBound = '1';
    document.addEventListener('keydown', (event) => {
      const current = settings.player || {};
      if (!current.fineSpeed) return;
      if (event.key !== '[' && event.key !== ']') return;
      const target = event.target;
      if (target && target.closest && target.closest('input, textarea, [contenteditable="true"]')) return;
      const player = getVideo();
      if (!player) return;
      const delta = event.key === ']' ? 0.05 : -0.05;
      const next = Math.min(16, Math.max(0.25, Math.round((player.playbackRate + delta) * 20) / 20));
      try {
        player.playbackRate = next;
        showToast(`Speed ${next.toFixed(2)}x`);
      } catch {}
      event.preventDefault();
    });
  }
}

/* -------------------------------------------------------------------------- */
/* In-app download button (replaces YouTube's inline button)                  */
/* -------------------------------------------------------------------------- */

function actionChildLabel(child) {
  let label = `${child.getAttribute('aria-label') || ''} ${child.getAttribute('title') || ''}`;
  try {
    if (child.shadowRoot) label += ` ${child.shadowRoot.textContent || ''}`;
  } catch {}
  return label;
}

function applyCompactInline(button) {
  button.style.setProperty('display', 'inline-flex', 'important');
  button.style.setProperty('width', 'auto', 'important');
  button.style.setProperty('min-width', '0', 'important');
  button.style.setProperty('max-width', 'max-content', 'important');
  button.style.setProperty('flex', '0 0 auto', 'important');
  button.style.setProperty('height', '34px', 'important');
  button.style.setProperty('padding', '0 10px', 'important');
  button.style.setProperty('box-sizing', 'border-box', 'important');
  button.style.setProperty('white-space', 'nowrap', 'important');
}

function safeInsert(container, node, before) {
  if (!container || !node) return false;
  try {
    const ref = before && before.parentElement === container ? before : null;
    container.insertBefore(node, ref);
    return true;
  } catch {
    try { container.appendChild(node); return true; } catch { return false; }
  }
}

function removeInjectedDownloadButton() {
  const isVisible = (row) => {
    const r = row.getBoundingClientRect();
    return r.width > 0 && r.height > 0 && r.top >= -40;
  };
  const candidates = Array.from(document.querySelectorAll(
    '#top-level-buttons-computed, #actions-inner, ytd-watch-metadata [role="group"], #actions, [aria-label="Actions"]'
  )).filter(isVisible);
  const visible = candidates.find((row) => Array.from(row.children).some((c) => /share/i.test(actionChildLabel(c))))
    || candidates[0];
  for (const button of Array.from(document.querySelectorAll('.ytd-desktop-download-btn'))) {
    applyCompactInline(button);
    if (!visible || !visible.contains(button)) button.remove();
  }
  if (!visible) return;

  for (const child of Array.from(visible.children)) {
    if (child.classList.contains('ytd-desktop-download-btn')
      || child.classList.contains('ytd-desktop-ryd-pill')
      || child.classList.contains('ytd-desktop-series-pill')) continue;
    if (/download/i.test(actionChildLabel(child))) {
      child.style.setProperty('display', 'none', 'important');
    }
  }
  if (visible.querySelector('.ytd-desktop-download-btn')) return;

  const button = document.createElement('button');
  button.className = 'ytd-desktop-download-btn';
  button.type = 'button';
  button.setAttribute('aria-label', 'Download options');
  const span = document.createElement('span');
  span.textContent = 'Download';
  button.appendChild(span);
  applyCompactInline(button);
  button.addEventListener('click', () => ipcRenderer.send('download:menu'));

  const share = Array.from(visible.children).find((child) => /share/i.test(actionChildLabel(child)));
  const before = share ? share.nextSibling : (visible.querySelector('.ytd-desktop-ryd-pill') || null);
  safeInsert(visible, button, before);
}

setInterval(() => { try { removeInjectedDownloadButton(); } catch {} }, 1000);

function makeOfflineEntry(className, withLabel) {
  const button = document.createElement('button');
  button.className = className;
  button.type = 'button';
  button.title = 'Downloaded videos (offline library)';
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', '24');
  svg.setAttribute('height', '24');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  path.setAttribute('d', 'M17 18v1H7v-1h10m1-6.5-1.4-1.4-3.1 3.1V4h-2v9.2L8.4 10.1 7 11.5l5 5 6-5z');
  svg.appendChild(path);
  if (withLabel) {
    const label = document.createElement('span');
    label.textContent = 'Downloads';
    button.append(svg, label);
  } else {
    button.appendChild(svg);
  }
  button.addEventListener('click', () => ipcRenderer.send('nav:offlineLibrary'));
  return button;
}

function injectOfflineSidebarEntry() {
  // Remove any earlier placement (e.g. inside the Subscriptions header).
  document.querySelectorAll('.ytd-desktop-offline-entry').forEach((el) => {
    if (el.closest('#header')) el.remove();
  });
  // Hide YouTube's native Downloads entry everywhere (full + mini guide).
  document.querySelectorAll(
    'ytd-guide-downloads-entry-renderer, ytd-guide-entry-renderer#downloads-entry, a[href*="/feed/downloads"]'
  ).forEach((el) => el.style.setProperty('display', 'none', 'important'));

  // Also cover the collapsed mini guide when YouTube shows it.
  const miniGuide = document.querySelector('ytd-mini-guide-renderer, yt-mini-guide-view-model');
  if (miniGuide && !miniGuide.querySelector('.ytd-desktop-offline-entry-mini')) {
    const mini = makeOfflineEntry('ytd-desktop-offline-entry-mini', false);
    mini.style.cssText = 'display:flex;align-items:center;justify-content:center;width:64px;height:64px;border:0;background:transparent;color:var(--yt-spec-text-primary,#f1f1f1);cursor:pointer;';
    safeInsert(miniGuide, mini, miniGuide.querySelector('a[href*="/feed/downloads"]'));
  }

  if (document.querySelector('.ytd-desktop-offline-entry')) return;

  // Generic anchor discovery: text, href, aria-label, then structural fallbacks.
  const nodes = Array.from(document.querySelectorAll(
    'ytd-guide-entry-renderer, yt-guide-entry-view-model, a[href], [role="link"], [aria-label]'
  ));
  const find = (re) => nodes.find((el) => re.test((el.textContent || '') + ' ' + (el.getAttribute('aria-label') || '')));
  const watchLater = find(/Watch Later/i)
    || document.querySelector('a[href*="watch_later"]');
  const playlists = find(/Playlists/i)
    || document.querySelector('a[href*="/feed/playlists"]');
  const subs = find(/^Subscriptions/i)
    || document.querySelector('a[href*="/feed/subscriptions"]');
  const nativeDownloads = document.querySelector('ytd-guide-downloads-entry-renderer');

  let container = null;
  let before = null;
  const row = watchLater || playlists;
  if (row && row.parentElement) {
    container = row.parentElement;
    before = (nativeDownloads && nativeDownloads.parentElement === container)
      ? nativeDownloads
      : row.nextSibling;
  } else if (subs && subs.parentElement) {
    const section = subs.closest('ytd-guide-collapsible-section-entry-renderer');
    container = section ? section.parentElement : subs.parentElement;
    before = section || subs;
  } else {
    const guide = document.querySelector('#guide, ytd-guide-section-renderer, .ytd-guide-section-renderer');
    if (guide && guide.children.length) {
      container = guide;
      before = find(/Shorts|Home/i)?.parentElement || guide.children[0];
    }
  }
  if (!container) return;
  safeInsert(container, makeOfflineEntry('ytd-desktop-offline-entry', true), before);
}

setInterval(() => { try { injectOfflineSidebarEntry(); } catch {} }, 1000);

let lastContextVideoId = null;

document.addEventListener('click', (event) => {
  const trigger = event.target && event.target.closest
    ? event.target.closest('[aria-label*="Action menu"], [aria-label*="More actions"], ytd-menu-renderer #button')
    : null;
  if (!trigger) return;
  const card = trigger.closest('ytd-video-renderer, ytd-rich-grid-media, ytd-compact-video-renderer, ytd-grid-video-renderer, ytd-rich-item-renderer');
  if (card) lastContextVideoId = videoIdFromCard(card) || lastContextVideoId;
}, true);

const processedMenuItems = new WeakSet();

function replaceFeedMenuDownload() {
  // Remove orphaned clones from previous popups.
  for (const clone of Array.from(document.querySelectorAll('.ytd-desktop-menu-download'))) {
    const prev = clone.previousElementSibling;
    if (!prev || !prev.classList.contains('ytd-desktop-native-download')) clone.remove();
  }
  const popup = document.querySelector('ytd-popup-container');
  if (!popup) return;
  const items = Array.from(popup.querySelectorAll('ytd-menu-service-item-renderer, yt-list-item-view-model'));
  for (const item of items) {
    const text = (item.textContent || '').trim();
    if (text !== 'Download' && text !== 'Download video') continue;
    if (item.classList.contains('ytd-desktop-menu-download')
      || item.classList.contains('ytd-desktop-native-download')
      || processedMenuItems.has(item)) continue;
    processedMenuItems.add(item);
    item.classList.add('ytd-desktop-native-download');
    const clone = item.cloneNode(true);
    clone.classList.remove('ytd-desktop-native-download');
    clone.classList.add('ytd-desktop-menu-download');
    clone.setAttribute('role', 'menuitem');
    clone.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      const dialog = item.closest('tp-yt-paper-dialog');
      if (dialog && typeof dialog.close === 'function') dialog.close();
      ipcRenderer.send('download:menuForId', lastContextVideoId);
    });
    item.parentElement.insertBefore(clone, item.nextSibling);
  }
}

setInterval(replaceFeedMenuDownload, 400);

/* -------------------------------------------------------------------------- */
/* Link utilities                                                              */
/* -------------------------------------------------------------------------- */

function sanitizeWatchUrl(raw) {
  try {
    const url = new URL(String(raw || ''), location.href);
    let id = null;
    if (url.hostname === 'youtu.be') id = url.pathname.split('/').filter(Boolean)[0];
    else if (url.hostname === 'www.youtube.com' || url.hostname === 'youtube.com'
      || url.hostname === 'm.youtube.com' || url.hostname === 'music.youtube.com') {
      if (url.pathname === '/watch') id = url.searchParams.get('v');
      else {
        const parts = url.pathname.split('/').filter(Boolean);
        if (['shorts', 'live', 'embed'].includes(parts[0])) id = parts[1];
      }
    }
    if (!id || !/^[A-Za-z0-9_-]{11}$/.test(id)) return String(raw);
    const privacy = settings.privacy || {};
    if (privacy.shortLinks) return `https://youtu.be/${id}`;
    const clean = new URL(`https://www.youtube.com/watch?v=${id}`);
    const t = url.searchParams.get('t');
    if (t) clean.searchParams.set('t', t);
    return clean.toString();
  } catch {
    return String(raw || '');
  }
}

function handleRedirectClick(event) {
  if (!settings.privacy || !settings.privacy.bypassRedirects) return;
  const anchor = event.target && event.target.closest
    ? event.target.closest('a[href*="youtube.com/redirect"], a[href*="youtu.be/redirect"]')
    : null;
  if (!anchor) return;
  try {
    const url = new URL(anchor.href, location.href);
    const target = url.searchParams.get('url') || url.searchParams.get('q');
    if (!target || !/^https?:\/\//i.test(target)) return;
    event.preventDefault();
    event.stopPropagation();
    ipcRenderer.send('app:openExternal', target);
  } catch {}
}

document.addEventListener('click', handleRedirectClick, true);

function injectCopyLinkButton() {
  const p = settings.player || {};
  if (!p.copyLinkButton) {
    document.querySelectorAll('.ytd-desktop-copy-link').forEach((el) => el.remove());
    return;
  }
  const controls = document.querySelector('#movie_player .ytp-right-controls');
  if (!controls || !currentVideoId || controls.querySelector('.ytd-desktop-copy-link')) return;
  const button = document.createElement('button');
  button.className = 'ytp-button ytd-desktop-copy-link';
  button.type = 'button';
  button.title = 'Copy video link';
  button.setAttribute('aria-label', 'Copy video link');
  button.textContent = '🔗';
  button.style.cssText = 'font-size:15px;line-height:1;';
  button.addEventListener('click', async (event) => {
    event.stopPropagation();
    let url = `https://www.youtube.com/watch?v=${currentVideoId}`;
    const video = getVideo();
    if (video && Number.isFinite(video.currentTime) && video.currentTime > 1) {
      url += `&t=${Math.floor(video.currentTime)}s`;
    }
    try {
      await navigator.clipboard.writeText(sanitizeWatchUrl(url));
      showToast('Video link copied', 'success');
    } catch {
      showToast('Could not copy link', 'error');
    }
  });
  controls.insertBefore(button, controls.firstChild);
}

/* -------------------------------------------------------------------------- */
/* Settings, toasts, player commands                                          */
/* -------------------------------------------------------------------------- */

function onSettingsChanged() {
  const nextSponsorKey = JSON.stringify(settings.sponsorBlock);
  if (nextSponsorKey !== sponsorKey) {
    sponsorKey = nextSponsorKey;
    sponsorSegments = [];
    lastSponsorTime = -1;
    if (currentVideoId && settings.sponsorBlock.enabled) fetchSponsor(currentVideoId);
  }
  if (!settings.returnDislike) removeRyd();
  else if (rydData) injectRyd();

  const nextDearrowKey = JSON.stringify(settings.dearrow);
  if (nextDearrowKey !== dearrowKey) {
    dearrowKey = nextDearrowKey;
    dearrowCache.clear();
    if (currentVideoId && dearrowNeedsData()) fetchDeArrow(currentVideoId);
    document.querySelectorAll('[data-ytd-dearrow-id]').forEach((el) => {
      delete el.dataset.ytdDearrowId;
      const title = el.querySelector('#video-title, #video-title-link, h3');
      if (title && el.dataset.ytdOriginalTitle) title.textContent = el.dataset.ytdOriginalTitle;
      const img = el.querySelector('ytd-thumbnail img, yt-img-shadow img');
      if (img && el.dataset.ytdOriginalThumb) img.src = el.dataset.ytdOriginalThumb;
    });
  }
}

function ensureToastRoot() {
  if (!document.body) return null;
  if (!toastRoot || !toastRoot.isConnected) {
    toastRoot = document.createElement('div');
    toastRoot.className = 'ytd-desktop-toast-container';
    document.body.appendChild(toastRoot);
  }
  return toastRoot;
}

function showToast(message, type = 'info', action = null) {
  if (!message) return;
  const root = ensureToastRoot();
  if (!root) return;
  while (root.children.length >= 3) root.firstElementChild.remove();

  const el = document.createElement('div');
  el.className = `ytd-desktop-toast ${type || 'info'}`;

  const icon = document.createElement('div');
  icon.className = 'icon';
  icon.textContent = type === 'success' ? '✓' : type === 'error' ? '!' : type === 'skip' ? '»' : 'i';

  const msg = document.createElement('div');
  msg.className = 'msg';
  msg.textContent = message;

  el.append(icon, msg);

  let timer = null;
  const dismiss = () => {
    if (timer) clearTimeout(timer);
    el.style.transition = 'opacity .18s ease, transform .18s ease';
    el.style.opacity = '0';
    el.style.transform = 'translateY(6px)';
    setTimeout(() => el.remove(), 200);
  };

  if (action) {
    const button = document.createElement('button');
    button.className = 'action';
    button.textContent = action.label || 'Undo';
    button.addEventListener('click', () => {
      try { action.onAction?.(); } catch {}
      dismiss();
    });
    el.appendChild(button);
  }

  const close = document.createElement('button');
  close.className = 'close';
  close.textContent = '×';
  close.title = 'Dismiss';
  close.addEventListener('click', dismiss);
  el.appendChild(close);

  root.appendChild(el);
  timer = setTimeout(dismiss, action ? 6500 : 4200);
  el.addEventListener('mouseenter', () => {
    if (timer) clearTimeout(timer);
  });
  el.addEventListener('mouseleave', () => {
    timer = setTimeout(dismiss, 2500);
  });
}

function playerCommand(command) {
  const video = getVideo();
  if (command === 'playpause') {
    if (!video) return;
    if (video.paused) video.play().catch(() => {});
    else video.pause();
  } else if (command === 'next') {
    document.querySelector('.ytp-next-button')?.click();
  } else if (command === 'prev') {
    document.querySelector('.ytp-prev-button')?.click();
  }
}

function keepInjected() {
  const safe = (fn) => { try { fn(); } catch {} };
  safe(applyWatchChrome);
  safe(ensureToastRoot);
  if (settings.returnDislike && rydData) safe(() => injectRyd());
  if (!adCssKey && settings.adFree) safe(() => applyAdCss());
  safe(applyFeatureCss);
  safe(applyDeArrow);
  safe(applyFeedFilters);
  safe(applyPlayerBehavior);
  safe(renderSponsorMarkers);
  safe(injectCopyLinkButton);
  safe(removeInjectedDownloadButton);
  safe(injectOfflineSidebarEntry);
  safe(replaceFeedMenuDownload);
  safe(updateSeriesTracker);
}

/* -------------------------------------------------------------------------- */
/* Series / playlist episode tracker                                            */
/* -------------------------------------------------------------------------- */

const SERIES_STORAGE_KEY = 'hextube.series.v1';
const SERIES_CSS = `
  .ytd-desktop-series-pill {
    display: inline-flex; align-items: center; gap: 6px;
    height: 34px; padding: 0 12px; border-radius: 18px;
    border: 1px solid rgba(255,255,255,.24);
    background: rgba(255,255,255,.08); color: #f1f1f1;
    font-size: 13px; font-weight: 600; white-space: nowrap;
    box-sizing: border-box; cursor: pointer;
  }
  .ytd-desktop-series-pill:hover { background: rgba(255,255,255,.16); }
  .ytd-desktop-series-pill::before { content: '↻'; font-size: 15px; }
`;
let seriesCssKey = null;
let lastSeriesSaveAt = 0;

function readSeriesMap() {
  try { return JSON.parse(localStorage.getItem(SERIES_STORAGE_KEY) || '{}') || {}; }
  catch { return {}; }
}

function writeSeriesMap(map) {
  try { localStorage.setItem(SERIES_STORAGE_KEY, JSON.stringify(map)); } catch {}
}

function formatSeriesTime(seconds) {
  const total = Math.max(0, Math.floor(Number(seconds) || 0));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
    : `${m}:${String(s).padStart(2, '0')}`;
}

function getPlayerTime() {
  const player = document.querySelector('#movie_player');
  try {
    if (player && typeof player.getCurrentTime === 'function') return Math.max(0, Number(player.getCurrentTime()) || 0);
  } catch {}
  const video = document.querySelector('#movie_player video');
  return video ? Math.max(0, Number(video.currentTime) || 0) : 0;
}

function getWatchTitle() {
  const el = document.querySelector('h1.ytd-watch-metadata yt-formatted-string, h1.title');
  const text = (el && el.textContent) || document.title.replace(/\s*-\s*YouTube\s*$/, '');
  return String(text || '').trim();
}

function recordSeriesProgress(listId, videoId) {
  if (!listId || !videoId || Date.now() - lastSeriesSaveAt < 2500) return;
  const map = readSeriesMap();
  const prev = map[listId] || {};
  const sameVideo = prev.videoId === videoId;
  const time = Math.round(getPlayerTime());
  // Wait until the video is actually playing before switching the saved episode,
  // so opening a playlist link doesn't immediately erase the previous episode.
  if (time < 3) return;
  if (sameVideo && prev.time > time + 5 && time < 20) return;
  lastSeriesSaveAt = Date.now();
  map[listId] = {
    videoId,
    title: sameVideo && prev.title ? prev.title : getWatchTitle(),
    time,
    playlistTitle: prev.playlistTitle || '',
    at: Date.now(),
  };
  writeSeriesMap(map);
}

function clearSeriesPills() {
  document.querySelectorAll('.ytd-desktop-series-pill').forEach((el) => el.remove());
}

function makeSeriesPill(label, onClick) {
  const button = document.createElement('button');
  button.className = 'ytd-desktop-series-pill';
  button.type = 'button';
  button.textContent = label;
  button.addEventListener('click', (event) => {
    event.stopPropagation();
    onClick();
  });
  return button;
}

function updateSeriesTracker() {
  if (!settings.series || !settings.series.enabled) {
    clearSeriesPills();
    return;
  }
  if (!seriesCssKey) {
    try { seriesCssKey = webFrame.insertCSS(SERIES_CSS); } catch {}
  }
  const params = new URLSearchParams(location.search);
  const listId = params.get('list') || '';
  const videoId = params.get('v') || '';
  if (!listId) {
    clearSeriesPills();
    return;
  }
  const saved = readSeriesMap()[listId];
  if (!saved || !saved.videoId) {
    clearSeriesPills();
    return;
  }

  const isWatch = /^\/watch\/?$/.test(location.pathname);
  const isPlaylist = /^\/playlist\/?$/.test(location.pathname);
  if (isWatch && videoId) {
    recordSeriesProgress(listId, videoId);
  }

  if (document.querySelector('.ytd-desktop-series-pill')) return;

  if (isWatch && videoId && saved.videoId === videoId && saved.time > 8 && getPlayerTime() < saved.time - 5) {
    const pill = makeSeriesPill(`Resume at ${formatSeriesTime(saved.time)}`, () => {
      const player = document.querySelector('#movie_player');
      if (player && typeof player.seekTo === 'function') {
        player.seekTo(saved.time, true);
      } else {
        const video = document.querySelector('#movie_player video');
        if (video) video.currentTime = saved.time;
      }
      pill.remove();
    });
    pill.title = 'Continue from your last watched position';
    const row = Array.from(document.querySelectorAll('#top-level-buttons-computed, #actions-inner'))
      .find((el) => {
        const r = el.getBoundingClientRect();
        return r.width > 0 && r.height > 0 && r.top >= -40;
      });
    if (row) row.appendChild(pill);
  } else if (isWatch && videoId && saved.videoId !== videoId) {
    const label = saved.title ? `Resume ${saved.title.slice(0, 42)}` : 'Resume last episode';
    const pill = makeSeriesPill(label, () => {
      const target = `https://www.youtube.com/watch?v=${encodeURIComponent(saved.videoId)}`
        + `&list=${encodeURIComponent(listId)}`
        + (saved.time > 5 ? `&t=${Math.floor(saved.time)}s` : '');
      location.assign(target);
    });
    pill.title = 'Jump to your last watched episode in this playlist';
    const row = Array.from(document.querySelectorAll('#top-level-buttons-computed, #actions-inner'))
      .find((el) => {
        const r = el.getBoundingClientRect();
        return r.width > 0 && r.height > 0 && r.top >= -40;
      });
    if (row) row.appendChild(pill);
  } else if (isPlaylist) {
    const label = saved.time > 5
      ? `Resume ${(saved.title || 'last episode').slice(0, 36)} at ${formatSeriesTime(saved.time)}`
      : `Resume ${(saved.title || 'last episode').slice(0, 42)}`;
    const pill = makeSeriesPill(label, () => {
      location.assign(`https://www.youtube.com/watch?v=${encodeURIComponent(saved.videoId)}`
        + `&list=${encodeURIComponent(listId)}`
        + (saved.time > 5 ? `&t=${Math.floor(saved.time)}s` : ''));
    });
    pill.title = 'Jump to your last watched episode in this playlist';
    const header = document.querySelector('#playlist-header, ytd-playlist-header-renderer');
    if (header) header.appendChild(pill);
  }
}
