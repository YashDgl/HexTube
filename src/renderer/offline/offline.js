'use strict';

(function () {
  const $ = (id) => document.getElementById(id);
  const params = new URLSearchParams(location.search);
  const file = params.get('file');
  const title = params.get('title');
  const stage = $('stage');
  const player = $('player');
  const fallback = $('fallback');
  const progressBar = $('progress-bar');
  const progressContainer = $('progress-container');
  const settingsMenu = $('settings-menu');

  let toastTimer = null;
  let hideTimer = null;
  let loop = false;
  let dragging = false;
  const boostLevels = [1, 1.5, 2, 3];
  let audioContext = null;
  let gainNode = null;
  let boostEnabled = false;
  let boostLevel = 1;

  function setBoostEnabled(enabled) {
    boostEnabled = Boolean(enabled);
    $('btn-boost').hidden = !boostEnabled;
    if (!boostEnabled) {
      boostLevel = 1;
      if (gainNode) gainNode.gain.value = 1;
      localStorage.setItem('hextube.offlineBoost', '1');
    }
  }

  function applyBoost() {
    const btn = $('btn-boost');
    btn.textContent = boostEnabled && boostLevel > 1 ? `${boostLevel}x` : '1x';
    if (!boostEnabled || boostLevel <= 1) {
      if (gainNode) gainNode.gain.value = 1;
      localStorage.setItem('hextube.offlineBoost', '1');
      return;
    }
    try {
      if (!gainNode) {
        const Context = window.AudioContext || window.webkitAudioContext;
        if (!Context) throw new Error('Web Audio unavailable');
        audioContext = new Context();
        const source = audioContext.createMediaElementSource(player);
        gainNode = audioContext.createGain();
        source.connect(gainNode);
        gainNode.connect(audioContext.destination);
      }
      gainNode.gain.value = boostLevel;
      if (audioContext && audioContext.state === 'suspended') audioContext.resume().catch(() => {});
    } catch {
      boostLevel = 1;
      btn.textContent = '1x';
      toast('Volume boost unavailable');
    }
    localStorage.setItem('hextube.offlineBoost', String(boostLevel));
  }

  $('btn-boost').addEventListener('click', () => {
    if (!boostEnabled) return;
    const index = boostLevels.indexOf(boostLevel);
    boostLevel = boostLevels[(index + 1) % boostLevels.length];
    applyBoost();
    toast(`Volume boost ${boostLevel}x`);
  });

  if (window.offlinePlayer && window.offlinePlayer.onSettings) {
    window.offlinePlayer.onSettings((cfg) => setBoostEnabled(cfg && cfg.player && cfg.player.volumeBoost));
  }
  if (window.offlinePlayer && window.offlinePlayer.getSettings) {
    window.offlinePlayer.getSettings()
      .then((cfg) => {
        setBoostEnabled(cfg && cfg.player && cfg.player.volumeBoost);
        if (boostEnabled) {
          const saved = Number(localStorage.getItem('hextube.offlineBoost')) || 1;
          boostLevel = boostLevels.reduce((best, level) => (Math.abs(level - saved) < Math.abs(best - saved) ? level : best), 1);
          if (boostLevel > 1) applyBoost();
          else $('btn-boost').textContent = '1x';
        }
      })
      .catch(() => {});
  }

  function toast(message) {
    const el = $('toast');
    el.textContent = message;
    el.hidden = false;
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { el.hidden = true; }, 2200);
  }

  function formatTime(seconds) {
    const total = Math.max(0, Math.floor(Number(seconds) || 0));
    const h = Math.floor(total / 3600);
    const m = Math.floor((total % 3600) / 60);
    const s = total % 60;
    return h ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
      : `${m}:${String(s).padStart(2, '0')}`;
  }

  function setIdle(idle) {
    stage.classList.toggle('idle', idle);
    if (window.offlinePlayer) window.offlinePlayer.setChrome(!idle);
  }

  function showControls() {
    setIdle(false);
    if (hideTimer) clearTimeout(hideTimer);
    if (fallback.hidden && !player.paused && settingsMenu.hidden) {
      hideTimer = setTimeout(() => setIdle(true), 2500);
    }
  }

  function updatePlayIcon() {
    const paused = player.paused;
    $('btn-play').querySelector('use').setAttribute('href', paused ? '#ic-play' : '#ic-pause');
    stage.classList.toggle('paused', paused);
    showControls();
  }

  function updateProgress() {
    const d = player.duration;
    if (Number.isFinite(d) && d > 0) {
      const pct = Math.min(100, (player.currentTime / d) * 100);
      $('play-progress').style.width = `${pct}%`;
      $('progress-thumb').style.left = `${pct}%`;
      $('time').textContent = `${formatTime(player.currentTime)} / ${formatTime(d)}`;
    } else {
      $('time').textContent = `0:00 / 0:00`;
    }
    if (player.buffered.length && Number.isFinite(d) && d > 0) {
      const end = player.buffered.end(player.buffered.length - 1);
      $('load-progress').style.width = `${Math.min(100, (end / d) * 100)}%`;
    }
  }

  function seekFromEvent(event) {
    if (!Number.isFinite(player.duration) || player.duration <= 0) return;
    const rect = progressBar.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width));
    player.currentTime = ratio * player.duration;
    updateProgress();
  }

  if (title) {
    document.title = title;
  }

  player.addEventListener('error', () => {
    fallback.hidden = false;
    player.hidden = true;
    $('controls').hidden = true;
    stage.classList.add('paused');
  });
  player.addEventListener('play', updatePlayIcon);
  player.addEventListener('pause', updatePlayIcon);
  player.addEventListener('timeupdate', updateProgress);
  player.addEventListener('progress', updateProgress);
  player.addEventListener('loadedmetadata', updateProgress);
  player.addEventListener('waiting', () => { $('spinner').hidden = false; });
  player.addEventListener('playing', () => { $('spinner').hidden = true; });
  player.addEventListener('canplay', () => { $('spinner').hidden = true; });
  player.addEventListener('ended', () => {
    if (!loop) stage.classList.add('paused');
  });
  player.addEventListener('click', () => {
    if (player.paused) player.play().catch(() => {});
    else player.pause();
  });
  player.addEventListener('dblclick', () => $('btn-full').click());

  if (file) {
    player.src = file;
    player.play().catch(() => {});
  } else {
    fallback.hidden = false;
  }

  ['mousemove', 'mousedown', 'pointermove', 'touchstart'].forEach((name) => {
    stage.addEventListener(name, showControls, { passive: true });
  });
  $('controls').addEventListener('mouseenter', () => {
    if (hideTimer) clearTimeout(hideTimer);
    stage.classList.remove('idle');
  });
  $('controls').addEventListener('mouseleave', showControls);

  $('center-play').addEventListener('click', () => player.play().catch(() => {}));
  $('btn-play').addEventListener('click', () => {
    if (player.paused) player.play().catch(() => {});
    else player.pause();
  });
  $('btn-back').addEventListener('click', () => { player.currentTime = Math.max(0, player.currentTime - 10); });
  $('btn-fwd').addEventListener('click', () => {
    if (Number.isFinite(player.duration)) player.currentTime = Math.min(player.duration, player.currentTime + 10);
  });

  progressContainer.addEventListener('mousemove', (event) => {
    const d = player.duration;
    if (!Number.isFinite(d) || d <= 0) return;
    const rect = progressBar.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width));
    $('hover-progress').style.width = `${ratio * 100}%`;
    const tip = $('time-tooltip');
    tip.hidden = false;
    tip.textContent = formatTime(ratio * d);
    tip.style.left = `${ratio * 100}%`;
    if (dragging) seekFromEvent(event);
  });
  progressContainer.addEventListener('mouseleave', () => {
    $('time-tooltip').hidden = true;
    $('hover-progress').style.width = '0';
  });
  progressContainer.addEventListener('pointerdown', (event) => {
    dragging = true;
    seekFromEvent(event);
  });
  document.addEventListener('pointerup', () => { dragging = false; });

  function updateVolumeIcon() {
    $('btn-mute').querySelector('use').setAttribute('href', player.muted || player.volume === 0 ? '#ic-mute' : '#ic-vol');
  }
  $('btn-mute').addEventListener('click', () => {
    player.muted = !player.muted;
    updateVolumeIcon();
  });
  $('volume').addEventListener('input', () => {
    player.volume = Number($('volume').value) / 100;
    player.muted = player.volume === 0;
    updateVolumeIcon();
  });

  $('btn-settings').addEventListener('click', (event) => {
    event.stopPropagation();
    settingsMenu.hidden = !settingsMenu.hidden;
    if (!settingsMenu.hidden) {
      if (hideTimer) clearTimeout(hideTimer);
      stage.classList.remove('idle');
    } else showControls();
  });
  document.addEventListener('click', (event) => {
    if (!settingsMenu.hidden && !event.target.closest('#settings-menu, #btn-settings')) {
      settingsMenu.hidden = true;
      showControls();
    }
  });

  const speeds = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 2];
  $('speed-options').innerHTML = speeds.map((rate) =>
    `<button class="menu-item${rate === 1 ? ' active' : ''}" data-rate="${rate}">${rate === 1 ? 'Normal' : `${rate}x`}</button>`
  ).join('');
  $('speed-options').addEventListener('click', (event) => {
    const button = event.target.closest('button[data-rate]');
    if (!button) return;
    player.playbackRate = Number(button.dataset.rate);
    $('speed-options').querySelectorAll('.menu-item').forEach((el) => el.classList.toggle('active', el === button));
  });

  $('btn-loop').addEventListener('click', () => {
    loop = !loop;
    player.loop = loop;
    $('btn-loop').textContent = `Loop: ${loop ? 'on' : 'off'}`;
  });

  $('btn-pip').addEventListener('click', async () => {
    try {
      if (document.pictureInPictureElement) await document.exitPictureInPicture();
      else await player.requestPictureInPicture();
    } catch { toast('Picture-in-picture unavailable'); }
  });
  $('btn-full').addEventListener('click', () => {
    if (document.fullscreenElement) document.exitFullscreen();
    else document.documentElement.requestFullscreen().catch(() => {});
  });

  let deleteArmed = false;
  let deleteTimer = null;
  function armDelete() {
    if (deleteArmed) return true;
    deleteArmed = true;
    if (deleteTimer) clearTimeout(deleteTimer);
    deleteTimer = setTimeout(() => { deleteArmed = false; }, 3500);
    toast('Click Delete again to confirm');
    return false;
  }
  async function doDelete() {
    try {
      const ok = await window.offlinePlayer.deleteVideo(file);
      if (!ok) toast('Could not delete file');
    } catch { toast('Could not delete file'); }
  }
  $('btn-delete-menu').addEventListener('click', () => { if (armDelete()) doDelete(); });

  document.addEventListener('keydown', (event) => {
    if (event.target && event.target.matches('input, select, textarea')) return;
    showControls();
    if (event.code === 'Space') { player.paused ? player.play().catch(() => {}) : player.pause(); event.preventDefault(); }
    else if (event.key === 'ArrowLeft') { player.currentTime = Math.max(0, player.currentTime - 5); event.preventDefault(); }
    else if (event.key === 'ArrowRight') { player.currentTime = Math.min(player.duration || 0, player.currentTime + 5); event.preventDefault(); }
    else if (event.key.toLowerCase() === 'm') { $('btn-mute').click(); }
    else if (event.key.toLowerCase() === 'f') { $('btn-full').click(); }
  });
})();
