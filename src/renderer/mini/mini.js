'use strict';

(function () {
  const api = window.mini;
  const titleEl = document.getElementById('mini-title');
  const player = document.getElementById('player');
  const skeleton = document.getElementById('skeleton');
  const errorEl = document.getElementById('error');
  const errorText = document.getElementById('error-text');

  function showError(message) {
    skeleton.classList.add('hidden');
    errorEl.hidden = false;
    if (message) errorText.textContent = message;
    player.style.visibility = 'hidden';
  }

  function openInApp() {
    api.openInApp();
  }

  document.getElementById('btn-open').addEventListener('click', openInApp);
  document.getElementById('btn-error-open').addEventListener('click', openInApp);
  document.getElementById('btn-close').addEventListener('click', () => api.close());

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      api.close();
    }
  });

  player.addEventListener('load', () => {
    skeleton.classList.add('hidden');
  });

  player.addEventListener('error', () => {
    showError('The video player could not be loaded. Open it in the main window instead.');
  });

  async function init() {
    try {
      const info = await api.getInfo();
      if (!info || !info.videoId) {
        showError('Open a video in the main window first, then start the mini player.');
        return;
      }

      titleEl.textContent = info.title || 'YouTube';
      titleEl.title = info.title || 'YouTube';
      document.title = `${info.title || 'YouTube'} - Mini player`;

      const start = Math.max(0, Math.floor(Number(info.start) || 0));
      const params = new URLSearchParams({
        autoplay: '1',
        playsinline: '1',
        rel: '0',
        modestbranding: '1',
      });
      // YouTube rejects embeds whose origin param does not match the parent
      // document (error 153). The loopback host gives this page a real
      // http://127.0.0.1 origin, so advertise exactly that.
      if (location.protocol === 'http:' || location.protocol === 'https:') {
        params.set('origin', location.origin);
        params.set('widget_referrer', location.href);
      }
      if (start > 0) params.set('start', String(start));

      player.src = `https://www.youtube.com/embed/${encodeURIComponent(info.videoId)}?${params.toString()}`;

      // If the embed never responds, offer a way back instead of an endless spinner.
      setTimeout(() => {
        if (!skeleton.classList.contains('hidden') && errorEl.hidden) {
          skeleton.querySelector('p').textContent = 'The player is taking longer than usual…';
        }
      }, 9000);
    } catch {
      showError('The mini player could not read the current video.');
    }
  }

  init();
})();
