'use strict';

(function () {
  const api = window.downloads;
  const listEl = document.getElementById('list');
  const template = document.getElementById('item-template');
  const emptyEl = document.getElementById('empty');
  const emptyTitle = document.getElementById('empty-title');
  const emptyText = document.getElementById('empty-text');
  const folderPath = document.getElementById('folder-path');
  const btnOpenFolder = document.getElementById('btn-open-folder');
  const btnClear = document.getElementById('btn-clear');
  const toastEl = document.getElementById('toast');
  const toastText = document.getElementById('toast-text');

  const countAll = document.getElementById('count-all');
  const countActive = document.getElementById('count-active');
  const countFinished = document.getElementById('count-finished');
  const tabs = Array.from(document.querySelectorAll('.tab'));

  const ACTIVE_STATUSES = new Set(['preparing', 'queued', 'downloading', 'processing']);
  const FINISHED_STATUSES = new Set(['completed', 'failed', 'cancelled', 'interrupted']);
  const ALL_STATUSES = ['queued', 'preparing', 'downloading', 'processing', 'completed', 'failed', 'cancelled', 'interrupted'];
  const QUALITY_LABELS = {
    best: 'Best available',
    2160: '2160p (4K)',
    1440: '1440p (2K)',
    1080: '1080p (Full HD)',
    720: '720p (HD)',
    480: '480p',
    audio: 'Audio only (MP3)',
  };
  const EMPTY_COPY = {
    all: {
      title: 'No downloads yet',
      html: 'Open a video in YouTube Desktop and press <kbd>Ctrl</kbd>+<kbd>D</kbd>, or use the download button in the toolbar.',
    },
    active: {
      title: 'Nothing downloading',
      html: 'Videos you download will appear here with live progress, speed and time remaining.',
    },
    finished: {
      title: 'No finished downloads',
      html: 'Completed, cancelled and failed downloads are kept here so you can replay them or retry.',
    },
  };

  const jobs = new Map();
  const views = new Map();

  let currentTab = 'all';
  try {
    currentTab = localStorage.getItem('ytd.downloads.tab') || 'all';
  } catch {}
  if (!['all', 'active', 'finished'].includes(currentTab)) currentTab = 'all';

  let clearArmed = false;
  let clearTimer = null;
  let toastTimer = null;

  /* ------------------------------------------------------------------------ */
  /* Formatting                                                                */
  /* ------------------------------------------------------------------------ */

  function formatBytes(bytes) {
    if (!Number.isFinite(bytes) || bytes <= 0) return '';
    const units = ['B', 'KB', 'MB', 'GB', 'TB'];
    let i = 0;
    let n = bytes;
    while (n >= 1024 && i < units.length - 1) {
      n /= 1024;
      i += 1;
    }
    return `${n >= 100 ? n.toFixed(0) : n.toFixed(1)} ${units[i]}`;
  }

  function formatDuration(seconds) {
    const total = Math.round(Number(seconds));
    if (!Number.isFinite(total) || total <= 0) return '';
    const h = Math.floor(total / 3600);
    const m = Math.floor((total % 3600) / 60);
    const s = total % 60;
    if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
    return `${m}:${String(s).padStart(2, '0')}`;
  }

  function formatEta(seconds) {
    const total = Math.max(0, Math.round(Number(seconds)));
    if (!Number.isFinite(total)) return '';
    if (total < 60) return `${Math.max(1, total)}s left`;
    if (total < 3600) {
      const m = Math.floor(total / 60);
      const s = total % 60;
      return s ? `${m}m ${s}s left` : `${m}m left`;
    }
    const h = Math.floor(total / 3600);
    const m = Math.floor((total % 3600) / 60);
    return m ? `${h}h ${m}m left` : `${h}h left`;
  }

  function formatDate(timestamp) {
    if (!Number.isFinite(timestamp)) return '';
    try {
      return new Intl.DateTimeFormat(undefined, {
        month: 'short',
        day: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
      }).format(new Date(timestamp));
    } catch {
      return '';
    }
  }

  function describe(job) {
    const status = job.status;
    const pct = Math.max(0, Math.min(100, Number(job.progress) || 0));
    const date = formatDate(job.completedAt || job.createdAt);
    const quality = job.qualityLabel || QUALITY_LABELS[job.quality] || '';

    if (status === 'downloading') {
      const parts = [];
      if (job.speed > 0) parts.push(`${formatBytes(job.speed)}/s`);
      if (Number.isFinite(Number(job.eta)) && Number(job.eta) > 0) parts.push(formatEta(job.eta));
      if (job.totalBytes > 0) {
        parts.push(`${formatBytes(job.downloadedBytes) || '0 B'} of ${formatBytes(job.totalBytes)}`);
      } else if (job.downloadedBytes > 0) {
        parts.push(formatBytes(job.downloadedBytes));
      }
      return {
        state: `Downloading ${Math.floor(pct)}%`,
        stats: parts.join('  ·  '),
      };
    }

    if (status === 'preparing') {
      return { state: 'Getting video info…', stats: quality };
    }

    if (status === 'queued') {
      return { state: 'In queue', stats: 'Waiting for a free slot' };
    }

    if (status === 'processing') {
      const stats = job.quality === 'audio' ? 'Converting audio…' : 'Merging audio and video…';
      return { state: 'Processing…', stats };
    }

    if (status === 'completed') {
      const size = formatBytes(job.totalBytes);
      const stats = [size, date].filter(Boolean).join('  ·  ');
      return {
        state: 'Completed',
        stats: stats || job.fileName || '',
      };
    }

    if (status === 'failed') {
      return {
        state: `Failed — ${job.error || 'Unknown error'}`,
        stats: date,
      };
    }

    if (status === 'interrupted') {
      return {
        state: 'Interrupted — the app closed before this finished',
        stats: date,
      };
    }

    return { state: 'Cancelled', stats: date };
  }

  /* ------------------------------------------------------------------------ */
  /* Rendering                                                                 */
  /* ------------------------------------------------------------------------ */

  function setVisible(el, value) {
    el.hidden = !value;
  }

  function buildView(job) {
    const el = template.content.firstElementChild.cloneNode(true);
    el.dataset.id = job.id;

    const img = el.querySelector('.thumb img');
    img.addEventListener('error', () => {
      img.hidden = true;
    });
    img.addEventListener('load', () => {
      img.hidden = false;
    });

    const refs = {
      el,
      img,
      title: el.querySelector('.dl-title'),
      meta: el.querySelector('.dl-meta'),
      duration: el.querySelector('.thumb-dur'),
      fill: el.querySelector('.dl-fill'),
      state: el.querySelector('.dl-state'),
      stats: el.querySelector('.dl-stats'),
      buttons: new Map(),
    };

    el.querySelectorAll('.dl-actions [data-action]').forEach((button) => {
      refs.buttons.set(button.dataset.action, button);
    });

    refs.title.addEventListener('click', () => {
      const current = jobs.get(job.id);
      if (current && current.status === 'completed') {
        if (current.offline) api.playOffline(job.id);
        else api.openFile(job.id);
      }
    });

    return refs;
  }

  function updateView(job) {
    const refs = views.get(job.id);
    if (!refs) return;

    const status = job.status;
    for (const name of ALL_STATUSES) refs.el.classList.toggle(name, name === status);
    const isActive = ACTIVE_STATUSES.has(status);
    const isFinished = FINISHED_STATUSES.has(status);
    refs.el.classList.toggle('is-active', isActive);
    refs.el.classList.toggle('is-finished', isFinished);
    refs.el.dataset.status = status;

    refs.title.textContent = job.title || 'YouTube video';
    refs.title.title = job.title || '';

    const quality = job.qualityLabel || QUALITY_LABELS[job.quality] || '';
    const duration = formatDuration(job.duration);
    refs.meta.textContent = [job.channel, quality, duration].filter(Boolean).join('  ·  ');

    if (duration) {
      refs.duration.hidden = false;
      refs.duration.textContent = duration;
    } else {
      refs.duration.hidden = true;
    }

    const thumbSrc = job.thumbnail
      || (job.videoId ? `https://i.ytimg.com/vi/${job.videoId}/mqdefault.jpg` : '');
    if (thumbSrc) {
      if (refs.img.getAttribute('src') !== thumbSrc) {
        refs.img.hidden = false;
        refs.img.src = thumbSrc;
      }
    } else {
      refs.img.hidden = true;
      refs.img.removeAttribute('src');
    }
    refs.img.alt = job.title || '';

    refs.fill.style.width = status === 'downloading' ? `${Math.max(0, Math.min(100, Number(job.progress) || 0))}%` : '';

    const info = describe(job);
    refs.state.textContent = info.state;
    refs.state.title = info.state;
    refs.stats.textContent = info.stats;
    refs.stats.title = status === 'completed' && job.filePath ? job.filePath : info.stats;

    setVisible(refs.buttons.get('cancel'), isActive);
    setVisible(refs.buttons.get('retry'), ['failed', 'cancelled', 'interrupted'].includes(status));
    const canFinish = status === 'completed' && Boolean(job.filePath);
    setVisible(refs.buttons.get('open'), canFinish && !job.offline);
    setVisible(refs.buttons.get('play-offline'), canFinish && Boolean(job.offline));
    setVisible(refs.buttons.get('folder'), canFinish && !job.offline);
    setVisible(refs.buttons.get('remove'), !isActive);
  }

  function addJob(job, prepend = true) {
    if (!job || !job.id) return;
    jobs.set(job.id, job);
    if (!views.has(job.id)) {
      const refs = buildView(job);
      views.set(job.id, refs);
      if (prepend) listEl.prepend(refs.el);
      else listEl.appendChild(refs.el);
    }
    updateView(job);
    refreshMeta();
  }

  function removeJob(id) {
    jobs.delete(id);
    const refs = views.get(id);
    if (refs) {
      refs.el.remove();
      views.delete(id);
    }
    refreshMeta();
  }

  function renderAll(items) {
    listEl.textContent = '';
    views.clear();
    jobs.clear();
    for (const job of items || []) {
      if (!job || !job.id) continue;
      jobs.set(job.id, job);
      const refs = buildView(job);
      views.set(job.id, refs);
      listEl.appendChild(refs.el);
      updateView(job);
    }
    refreshMeta();
  }

  /* ------------------------------------------------------------------------ */
  /* Summary, tabs, empty state                                                */
  /* ------------------------------------------------------------------------ */

  function computeCounts() {
    let active = 0;
    let finished = 0;
    for (const job of jobs.values()) {
      if (ACTIVE_STATUSES.has(job.status)) active += 1;
      else if (FINISHED_STATUSES.has(job.status)) finished += 1;
    }
    return { all: jobs.size, active, finished };
  }

  function refreshEmpty() {
    let visible = 0;
    for (const job of jobs.values()) {
      if (currentTab === 'all') visible += 1;
      else if (currentTab === 'active' && ACTIVE_STATUSES.has(job.status)) visible += 1;
      else if (currentTab === 'finished' && FINISHED_STATUSES.has(job.status)) visible += 1;
    }
    const show = visible === 0;
    emptyEl.classList.toggle('show', show);
    listEl.hidden = show;
    const copy = EMPTY_COPY[currentTab] || EMPTY_COPY.all;
    emptyTitle.textContent = copy.title;
    emptyText.innerHTML = copy.html;
  }

  function refreshMeta() {
    const counts = computeCounts();
    countAll.textContent = String(counts.all);
    countActive.textContent = String(counts.active);
    countFinished.textContent = String(counts.finished);
    tabs.find((tab) => tab.dataset.tab === 'active')?.classList.toggle('has-active', counts.active > 0);

    btnClear.disabled = counts.finished === 0;
    if (counts.finished === 0) resetClearConfirm();

    document.title = counts.active > 0
      ? `(${counts.active}) Downloads - YouTube Desktop`
      : 'Downloads - YouTube Desktop';

    refreshEmpty();
  }

  function setTab(tab) {
    if (!['all', 'active', 'finished'].includes(tab)) return;
    currentTab = tab;
    document.body.dataset.tab = tab;
    for (const button of tabs) {
      const selected = button.dataset.tab === tab;
      button.classList.toggle('active', selected);
      button.setAttribute('aria-selected', selected ? 'true' : 'false');
    }
    try {
      localStorage.setItem('ytd.downloads.tab', tab);
    } catch {}
    refreshEmpty();
  }

  /* ------------------------------------------------------------------------ */
  /* Actions                                                                   */
  /* ------------------------------------------------------------------------ */

  listEl.addEventListener('click', (event) => {
    const button = event.target.closest('button[data-action]');
    if (!button) return;
    const item = button.closest('.dl');
    const id = item?.dataset.id;
    if (!id) return;
    const action = button.dataset.action;

    if (action === 'cancel') api.cancel(id);
    else if (action === 'retry') api.retry(id);
    else if (action === 'remove') api.remove(id);
    else if (action === 'open') api.openFile(id);
    else if (action === 'play-offline') api.playOffline(id);
    else if (action === 'folder') api.openFolder(id);
  });

  for (const tab of tabs) {
    tab.addEventListener('click', () => setTab(tab.dataset.tab));
  }

  btnOpenFolder.addEventListener('click', () => api.openDir());

  function resetClearConfirm() {
    clearArmed = false;
    btnClear.classList.remove('confirm');
    btnClear.textContent = 'Clear finished';
    if (clearTimer) {
      clearTimeout(clearTimer);
      clearTimer = null;
    }
  }

  btnClear.addEventListener('click', () => {
    if (btnClear.disabled) return;
    if (!clearArmed) {
      clearArmed = true;
      btnClear.classList.add('confirm');
      btnClear.textContent = 'Click again to clear';
      clearTimer = setTimeout(resetClearConfirm, 3200);
      return;
    }
    resetClearConfirm();
    api.clearCompleted();
    showToast('Finished downloads removed');
  });

  /* ------------------------------------------------------------------------ */
  /* Toast and folder path                                                     */
  /* ------------------------------------------------------------------------ */

  function showToast(message) {
    if (!message) return;
    toastText.textContent = message;
    toastEl.classList.add('show');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove('show'), 2400);
  }

  async function loadFolderPath() {
    try {
      const dir = await api.outputDir();
      folderPath.textContent = dir || 'Videos folder';
      folderPath.title = dir || '';
    } catch {
      folderPath.textContent = 'Videos folder';
    }
  }

  /* ------------------------------------------------------------------------ */
  /* Init                                                                      */
  /* ------------------------------------------------------------------------ */

  setTab(currentTab);
  loadFolderPath();

  if (api) {
    api.list().then(renderAll).catch(() => {});
    api.onUpdate((job) => addJob(job, true));
    api.onRemoved((id) => removeJob(id));
    api.onSettings?.(() => loadFolderPath());
  }
})();
