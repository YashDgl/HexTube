'use strict';

(function () {
  const api = window.desktop || null;

  const $ = (selector) => document.querySelector(selector);
  const splash = $('#splash');
  const splashStatus = $('#splash-status');

  const btnMenu = $('#btn-menu');
  const btnBrand = $('#btn-brand');
  const btnBack = $('#btn-back');
  const btnForward = $('#btn-forward');
  const btnReload = $('#btn-reload');
  const btnDownload = $('#btn-download');
  const btnMini = $('#btn-mini');
  const btnPin = $('#btn-pin');
  const btnSettings = $('#btn-settings');
  const btnMore = $('#btn-more');
  const dlBadge = $('#dl-badge');

  const searchForm = $('#search-form');
  const searchInput = $('#search-input');
  const searchClear = $('#search-clear');
  const searchFormCompact = $('#search-form-compact');
  const searchInputCompact = $('#search-input-compact');
  const btnSearchCompact = $('#btn-search-compact');
  const searchClose = $('#search-close');

  let state = {
    canGoBack: false,
    canGoForward: false,
    loading: false,
    isVideo: false,
    alwaysOnTop: false,
    splash: true,
    activeDownloads: 0,
  };
  let splashHidden = false;
  let splashStatusTimer = null;
  let statusStage = 0;

  /* ------------------------------------------------------------------------ */
  /* State                                                                     */
  /* ------------------------------------------------------------------------ */

  function applyState(next) {
    if (!next) return;
    state = { ...state, ...next };

    btnBack.disabled = !state.canGoBack;
    btnForward.disabled = !state.canGoForward;
    btnReload.classList.toggle('spinning', Boolean(state.loading));
    btnReload.title = state.loading ? 'Stop loading' : 'Reload (Ctrl+R)';
    btnReload.setAttribute('aria-label', state.loading ? 'Stop loading' : 'Reload');

    btnDownload.disabled = !state.isVideo;
    btnDownload.title = state.isVideo
      ? 'Download this video (Ctrl+D)'
      : 'Open a video to download it (Ctrl+D)';

    btnPin.classList.toggle('active', Boolean(state.alwaysOnTop));
    btnPin.title = state.alwaysOnTop ? 'Always on top: on (Ctrl+Shift+T)' : 'Always on top (Ctrl+Shift+T)';
    btnPin.setAttribute('aria-pressed', state.alwaysOnTop ? 'true' : 'false');

    updateDownloadBadge(Number(state.activeDownloads) || 0);

    if (state.splash === false) finishSplash();
  }

  function updateDownloadBadge(count) {
    if (count > 0) {
      dlBadge.hidden = false;
      dlBadge.textContent = count > 9 ? '9+' : String(count);
      btnDownload.classList.add('has-downloads');
    } else {
      dlBadge.hidden = true;
      btnDownload.classList.remove('has-downloads');
    }
  }

  /* ------------------------------------------------------------------------ */
  /* Splash                                                                    */
  /* ------------------------------------------------------------------------ */

  function finishSplash() {
    if (splashHidden) return;
    splashHidden = true;
    document.body.classList.add('ready');
    if (splashStatusTimer) clearInterval(splashStatusTimer);
    if (!splash) return;
    splash.classList.add('leaving');
    setTimeout(() => {
      splash.classList.add('gone');
      splash.remove();
    }, 500);
  }

  if (splashStatus) {
    splashStatusTimer = setInterval(() => {
      if (splashHidden) return;
      statusStage += 1;
      if (statusStage === 6) splashStatus.textContent = 'Warming up your subscriptions…';
      else if (statusStage === 12) splashStatus.textContent = 'Still loading — YouTube can take a moment…';
      else if (statusStage === 24) splashStatus.textContent = 'Check your internet connection if this persists.';
    }, 1000);
  }

  /* ------------------------------------------------------------------------ */
  /* Window controls overlay spacing                                           */
  /* ------------------------------------------------------------------------ */

  function updateWco() {
    const fallback = 138;
    let width = fallback;
    try {
      const overlay = navigator.windowControlsOverlay;
      if (overlay && overlay.visible) {
        const rect = overlay.getTitlebarAreaRect();
        const right = Math.round(window.innerWidth - (rect.x + rect.width));
        if (right > 40 && right < 260) width = right;
      }
    } catch {
      // keep fallback
    }
    document.documentElement.style.setProperty('--wco-width', `${width}px`);
  }

  updateWco();
  window.addEventListener('resize', updateWco);
  try {
    navigator.windowControlsOverlay?.addEventListener('geometrychange', updateWco);
  } catch {}

  /* ------------------------------------------------------------------------ */
  /* Search                                                                    */
  /* ------------------------------------------------------------------------ */

  function compactMode() {
    return window.matchMedia('(max-width: 760px)').matches;
  }

  function setClearVisibility() {
    searchClear.hidden = searchInput.value.length === 0;
  }

  function syncInputs(source) {
    if (source === searchInput && searchInputCompact.value !== searchInput.value) {
      searchInputCompact.value = searchInput.value;
    } else if (source === searchInputCompact && searchInput.value !== searchInputCompact.value) {
      searchInput.value = searchInputCompact.value;
    }
    setClearVisibility();
  }

  function submitSearch(value) {
    const query = String(value || '').trim();
    if (!query) {
      focusSearch();
      return;
    }
    api?.search(query);
    if (document.body.classList.contains('search-expanded')) collapseSearch();
    document.activeElement?.blur?.();
  }

  function focusSearch() {
    if (compactMode()) {
      api?.setSearchExpanded(true);
    } else {
      searchInput.focus();
      searchInput.select();
    }
  }

  function collapseSearch() {
    api?.setSearchExpanded(false);
  }

  searchForm.addEventListener('submit', (event) => {
    event.preventDefault();
    submitSearch(searchInput.value);
  });

  searchFormCompact.addEventListener('submit', (event) => {
    event.preventDefault();
    submitSearch(searchInputCompact.value);
  });

  searchInput.addEventListener('input', () => syncInputs(searchInput));
  searchInputCompact.addEventListener('input', () => syncInputs(searchInputCompact));

  searchClear.addEventListener('click', () => {
    searchInput.value = '';
    searchInputCompact.value = '';
    setClearVisibility();
    searchInput.focus();
  });

  btnSearchCompact.addEventListener('click', () => api?.setSearchExpanded(true));
  searchClose.addEventListener('click', collapseSearch);

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && document.body.classList.contains('search-expanded')) {
      event.preventDefault();
      collapseSearch();
    }
  });

  /* ------------------------------------------------------------------------ */
  /* Navigation and actions                                                    */
  /* ------------------------------------------------------------------------ */

  btnMenu.addEventListener('click', () => api?.showMenu());
  btnBrand.addEventListener('click', () => api?.nav('home'));
  btnMore.addEventListener('click', () => api?.showMenu());
  btnBack.addEventListener('click', () => api?.nav('back'));
  btnForward.addEventListener('click', () => api?.nav('forward'));
  btnReload.addEventListener('click', () => api?.nav('reload'));
  btnDownload.addEventListener('click', () => api?.downloadMenu());
  btnMini.addEventListener('click', () => api?.openMini());
  btnSettings.addEventListener('click', () => api?.openSettings());
  btnPin.addEventListener('click', () => api?.togglePin());

  /* ------------------------------------------------------------------------ */
  /* Bridge events                                                             */
  /* ------------------------------------------------------------------------ */

  if (api) {
    api.onState(applyState);

    api.onSplashDone(() => finishSplash());

    api.onSearchExpanded((expanded) => {
      document.body.classList.toggle('search-expanded', Boolean(expanded));
      if (expanded) {
        const value = searchInput.value;
        searchInputCompact.value = value;
        setTimeout(() => {
          searchInputCompact.focus();
          searchInputCompact.select();
        }, 40);
      } else if (document.activeElement === searchInputCompact) {
        searchInputCompact.blur();
      }
    });

    api.onFocusSearch(() => focusSearch());

    api.getState().then(applyState).catch(() => {});
  }

  // Safety net: never trap the user behind the splash forever.
  setTimeout(() => {
    if (!splashHidden) finishSplash();
  }, 16000);
})();
