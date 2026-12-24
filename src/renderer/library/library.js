'use strict';

(function () {
  const api = window.offlineLibrary;
  const listEl = document.getElementById('list');
  let itemsCache = [];

  function escapeHtml(value) {
    return String(value || '').replace(/[&<>"']/g, (char) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
    }[char]));
  }

  function formatBytes(bytes) {
    if (!bytes) return '';
    const units = ['B', 'KB', 'MB', 'GB'];
    let n = Number(bytes);
    let i = 0;
    while (n >= 1024 && i < units.length - 1) { n /= 1024; i += 1; }
    return `${n.toFixed(n >= 10 || i === 0 ? 0 : 1)} ${units[i]}`;
  }

  function formatDuration(seconds) {
    const total = Math.round(Number(seconds) || 0);
    if (!total) return '';
    const h = Math.floor(total / 3600);
    const m = Math.floor((total % 3600) / 60);
    const s = total % 60;
    return h ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
      : `${m}:${String(s).padStart(2, '0')}`;
  }

  function render(items) {
    itemsCache = items;
    if (!items.length) {
      listEl.innerHTML = `<div class="empty">
        <strong>No offline videos yet</strong>
        Open any video while online, press <b>Ctrl+D</b>, and choose
        <b>Save inside the app</b>. It will appear here and play without internet.
      </div>`;
      return;
    }
    listEl.innerHTML = `<div class="grid">${items.map((item, index) => `
      <article class="item" data-id="${escapeHtml(item.id)}" data-index="${index}">
        <div class="thumb">
          ${item.thumb ? `<img src="${escapeHtml(item.thumb)}" alt="" loading="lazy">` : ''}
          <span class="play-badge">▶</span>
        </div>
        <div class="body">
          <h2 class="title">${escapeHtml(item.title)}</h2>
          <p class="meta">${escapeHtml(item.channel)}</p>
          <p class="meta">${escapeHtml(item.quality)}${item.duration ? ` · ${formatDuration(item.duration)}` : ''}${item.size ? ` · ${formatBytes(item.size)}` : ''}</p>
          <div class="card-actions">
            <span class="tag">Available offline</span>
            <button class="del-btn" type="button" title="Delete downloaded video">Delete</button>
          </div>
        </div>
      </article>`).join('')}</div>`;
    listEl.querySelectorAll('.item img').forEach((img) => {
      img.addEventListener('error', () => { img.hidden = true; });
    });
    listEl.querySelectorAll('.item').forEach((card) => {
      card.addEventListener('click', () => api.play(itemsCache[Number(card.dataset.index)].id));
      const del = card.querySelector('.del-btn');
      del.addEventListener('click', async (event) => {
        event.stopPropagation();
        if (del.dataset.armed !== '1') {
          del.dataset.armed = '1';
          del.textContent = 'Confirm delete';
          setTimeout(() => {
            if (del.isConnected) { del.dataset.armed = '0'; del.textContent = 'Delete'; }
          }, 3500);
          return;
        }
        del.disabled = true;
        const ok = await api.remove(itemsCache[Number(card.dataset.index)].id);
        if (ok) refresh();
        else { del.disabled = false; del.textContent = 'Could not delete'; }
      });
    });
  }

  function refresh() {
    if (api) api.list().then(render).catch(() => render([]));
  }

  document.getElementById('btn-retry').addEventListener('click', () => api.retry());
  document.getElementById('btn-manager').addEventListener('click', () => api.openDownloads());

  if (api) {
    api.onChanged(refresh);
    refresh();
  } else {
    render([]);
  }
})();
