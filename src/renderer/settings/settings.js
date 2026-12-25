'use strict';

(function () {
  const api = window.settings;
  const $ = (selector) => document.querySelector(selector);

  const sponsorCatsWrap = $('#sponsor-cats-wrap');
  const sponsorCats = $('#sponsor-cats');
  const chips = Array.from(sponsorCats.querySelectorAll('.chip'));
  const boundInputs = Array.from(document.querySelectorAll('[data-key]'));

  const folderPath = $('#download-folder');
  const btnChooseFolder = $('#btn-choose-folder');
  const btnOpenFolder = $('#btn-open-folder');

  const optZoom = $('#opt-zoom');
  const zoomValue = $('#zoom-value');
  const btnZoomReset = $('#btn-zoom-reset');
  const startupDesc = $('#startup-desc');

  const versionApp = $('#version-app');
  const versionElectron = $('#version-electron');
  const versionChrome = $('#version-chrome');
  const versionNode = $('#version-node');
  const versionYtdlp = $('#version-ytdlp');

  const btnCheckUpdates = $('#btn-check-updates');
  const btnReset = $('#btn-reset');
  const btnExport = $('#btn-export');
  const btnImport = $('#btn-import');
  const toastEl = $('#toast');
  const toastText = $('#toast-text');

  let current = null;
  let lastFolderSetting = null;
  let folderRequestId = 0;
  let toastTimer = null;
  let resetArmed = false;
  let resetTimer = null;
  let zoomSaveTimer = null;
  const inputTimers = new Map();

  /* ------------------------------------------------------------------------ */
  /* Helpers                                                                   */
  /* ------------------------------------------------------------------------ */

  function showToast(message) {
    if (!message) return;
    toastText.textContent = message;
    toastEl.classList.add('show');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove('show'), 2100);
  }

  function getByPath(obj, keyPath) {
    let node = obj;
    for (const part of String(keyPath).split('.')) {
      if (!node || typeof node !== 'object') return undefined;
      node = node[part];
    }
    return node;
  }

  function valueOf(input) {
    const type = input.dataset.type || 'string';
    if (type === 'bool') return Boolean(input.checked);
    if (type === 'number') return Number(input.value) || 0;
    return input.value;
  }

  function setZoomUi(factor) {
    const value = Math.round(Math.min(2, Math.max(0.5, Number(factor) || 1)) * 100);
    optZoom.value = String(value);
    zoomValue.textContent = `${value}%`;
    const fill = ((value - 50) / 150) * 100;
    optZoom.style.setProperty('--fill', `${Math.max(0, Math.min(100, fill))}%`);
  }

  async function loadFolder() {
    const requestId = ++folderRequestId;
    try {
      const dir = await api.downloadsFolder();
      if (requestId !== folderRequestId) return;
      folderPath.textContent = dir || 'Default videos folder';
      folderPath.title = dir || '';
    } catch {
      if (requestId !== folderRequestId) return;
      folderPath.textContent = 'Default videos folder';
    }
  }

  /* ------------------------------------------------------------------------ */
  /* Apply config                                                              */
  /* ------------------------------------------------------------------------ */

  function applyConfig(config) {
    if (!config) return;
    current = config;

    for (const input of boundInputs) {
      const value = getByPath(config, input.dataset.key);
      if (value === undefined) continue;
      if (input.type === 'checkbox') input.checked = Boolean(value);
      else input.value = value;
    }

    const categories = new Set(config.sponsorBlock.categories || []);
    for (const chip of chips) {
      chip.setAttribute('aria-pressed', categories.has(chip.dataset.cat) ? 'true' : 'false');
    }
    sponsorCatsWrap.classList.toggle('disabled', !config.sponsorBlock.enabled);

    setZoomUi(config.zoom || 1);

    if (config.downloads.folder !== lastFolderSetting) {
      lastFolderSetting = config.downloads.folder;
      loadFolder();
    }
  }

  /* ------------------------------------------------------------------------ */
  /* Writes                                                                    */
  /* ------------------------------------------------------------------------ */

  async function commit(key, value) {
    if (!api) return null;
    try {
      const config = await api.set(key, value);
      applyConfig(config);
      showToast('Settings saved');
      return config;
    } catch {
      showToast('Could not save that setting');
      try {
        applyConfig(await api.get());
      } catch {}
      return null;
    }
  }

  for (const input of boundInputs) {
    input.addEventListener('change', () => {
      const value = valueOf(input);
      const isTyping = input.tagName === 'INPUT' && ['text', 'number'].includes(input.type);
      if (!isTyping) {
        commit(input.dataset.key, value);
        return;
      }
      const timer = inputTimers.get(input);
      if (timer) clearTimeout(timer);
      inputTimers.set(input, setTimeout(() => {
        inputTimers.delete(input);
        commit(input.dataset.key, value);
      }, 300));
    });
  }

  for (const chip of chips) {
    chip.addEventListener('click', () => {
      if (!current) return;
      const set = new Set(current.sponsorBlock.categories || []);
      const category = chip.dataset.cat;
      if (set.has(category)) set.delete(category);
      else set.add(category);
      commit('sponsorBlock.categories', Array.from(set));
    });
  }

  optZoom.addEventListener('input', () => {
    const value = Number(optZoom.value) || 100;
    zoomValue.textContent = `${value}%`;
    const fill = ((value - 50) / 150) * 100;
    optZoom.style.setProperty('--fill', `${Math.max(0, Math.min(100, fill))}%`);
    if (zoomSaveTimer) clearTimeout(zoomSaveTimer);
    zoomSaveTimer = setTimeout(() => {
      zoomSaveTimer = null;
      commit('zoom', value / 100);
    }, 260);
  });

  btnZoomReset.addEventListener('click', () => {
    if (zoomSaveTimer) {
      clearTimeout(zoomSaveTimer);
      zoomSaveTimer = null;
    }
    setZoomUi(1);
    commit('zoom', 1);
  });

  btnChooseFolder.addEventListener('click', async () => {
    btnChooseFolder.disabled = true;
    try {
      const folder = await api.chooseFolder();
      if (folder) {
        await loadFolder();
        showToast('Download folder updated');
      }
    } catch {
      showToast('Could not change the download folder');
    } finally {
      btnChooseFolder.disabled = false;
    }
  });

  btnOpenFolder.addEventListener('click', () => api.openFolder());

  /* ------------------------------------------------------------------------ */
  /* Categories                                                                */
  /* ------------------------------------------------------------------------ */

  const catButtons = Array.from(document.querySelectorAll('.cat-btn'));
  for (const button of catButtons) {
    button.addEventListener('click', () => {
      const target = document.getElementById(button.dataset.target);
      if (!target) return;
      catButtons.forEach((btn) => btn.classList.toggle('active', btn === button));
      target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  }

  /* ------------------------------------------------------------------------ */
  /* Import / export / reset                                                   */
  /* ------------------------------------------------------------------------ */

  btnExport.addEventListener('click', async () => {
    try {
      const saved = await api.export();
      showToast(saved ? 'Settings exported' : 'Export cancelled');
    } catch {
      showToast('Could not export settings');
    }
  });

  btnImport.addEventListener('click', async () => {
    try {
      const config = await api.import();
      if (config) {
        lastFolderSetting = null;
        applyConfig(config);
        await loadFolder();
        showToast('Settings imported');
      } else {
        showToast('Import cancelled');
      }
    } catch {
      showToast('Could not import settings');
    }
  });

  function disarmReset() {
    resetArmed = false;
    btnReset.classList.remove('confirm');
    btnReset.textContent = 'Reset settings';
    if (resetTimer) {
      clearTimeout(resetTimer);
      resetTimer = null;
    }
  }

  btnReset.addEventListener('click', async () => {
    if (!resetArmed) {
      resetArmed = true;
      btnReset.classList.add('confirm');
      btnReset.textContent = 'Click again to confirm';
      resetTimer = setTimeout(disarmReset, 3500);
      return;
    }
    disarmReset();
    try {
      const config = await api.reset();
      lastFolderSetting = null;
      applyConfig(config);
      await loadFolder();
      showToast('Settings reset to defaults');
    } catch {
      showToast('Could not reset settings');
    }
  });

  /* ------------------------------------------------------------------------ */
  /* Links and versions                                                        */
  /* ------------------------------------------------------------------------ */

  document.querySelectorAll('.link-btn[data-url]').forEach((button) => {
    button.addEventListener('click', () => api.openExternal(button.dataset.url));
  });

  async function loadVersions() {
    try {
      const versions = await api.versions();
      versionApp.textContent = versions.app || '—';
      versionElectron.textContent = versions.electron || '—';
      versionChrome.textContent = versions.chrome || '—';
      versionNode.textContent = versions.node || '—';
      versionYtdlp.textContent = versions.ytdlp || '—';
      if (!versions.packaged) {
        const startup = $('#opt-startup');
        startup.checked = false;
        startup.disabled = true;
        startupDesc.textContent = 'Launch with Windows once the app is installed (available in the packaged build).';
      }
    } catch {}
  }

  btnCheckUpdates.addEventListener('click', async () => {
    btnCheckUpdates.disabled = true;
    btnCheckUpdates.textContent = 'Checking…';
    try {
      const release = await api.checkUpdates(true);
      if (release) {
        showToast(`HexTube ${release.version} available — installing…`);
        api.installUpdates();
        return;
      }
      showToast('You are on the latest version');
    } catch {
      showToast('Could not check for updates');
    } finally {
      btnCheckUpdates.disabled = false;
      btnCheckUpdates.textContent = 'Check now';
    }
  });

  /* ------------------------------------------------------------------------ */
  /* Init                                                                      */
  /* ------------------------------------------------------------------------ */

  if (api) {
    api.onUpdate((config) => applyConfig(config));
    api.get()
      .then((config) => applyConfig(config))
      .catch(() => {})
      .finally(() => requestAnimationFrame(() => document.body.classList.add('ready')));
    loadVersions();
    loadFolder();
  } else {
    document.body.classList.add('ready');
  }
})();
