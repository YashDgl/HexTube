'use strict';

const { EventEmitter } = require('node:events');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const readline = require('node:readline');

const QUALITY_SELECTORS = {
  best: 'bv*+ba/bv*/b',
  2160: 'bv*[height<=2160][protocol^=https]+ba[protocol^=https]/b[height<=2160][protocol^=https]/bv*[height<=2160]+ba/b[height<=2160]/bv*[height<=2160]/b',
  1440: 'bv*[height<=1440][protocol^=https]+ba[protocol^=https]/b[height<=1440][protocol^=https]/bv*[height<=1440]+ba/b[height<=1440]/bv*[height<=1440]/b',
  1080: 'bv*[height<=1080][protocol^=https]+ba[protocol^=https]/b[height<=1080][protocol^=https]/bv*[height<=1080]+ba/b[height<=1080]/bv*[height<=1080]/b',
  720: 'bv*[height<=720][protocol^=https]+ba[protocol^=https]/b[height<=720][protocol^=https]/bv*[height<=720]+ba/b[height<=720]/bv*[height<=720]/b',
  480: 'bv*[height<=480][protocol^=https]+ba[protocol^=https]/b[height<=480][protocol^=https]/bv*[height<=480]+ba/b[height<=480]/bv*[height<=480]/b',
  audio: 'ba/b',
};

const QUALITY_LABELS = {
  best: 'Best available',
  2160: '2160p (4K)',
  1440: '1440p (2K)',
  1080: '1080p (Full HD)',
  720: '720p (HD)',
  480: '480p',
  audio: 'Audio only (MP3)',
};

// YouTube rotates player clients and sometimes returns only storyboards on the
// default client. Trying several clients in order recovers full format lists.
const PLAYER_CLIENT_ARGS = [
  '--extractor-args',
  'youtube:player_client=tv_embedded,visionos,android_vr,web_safari,tv,web',
];

function stripAnsi(str) {
  return String(str).replace(/\u001b\[[0-9;]*m/g, '');
}

function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) return '';
  const units = ['B', 'KB', 'MB', 'GB'];
  let i = 0;
  let n = bytes;
  while (n >= 1024 && i < units.length - 1) {
    n /= 1024;
    i += 1;
  }
  return `${n >= 100 ? n.toFixed(0) : n.toFixed(1)} ${units[i]}`;
}

class DownloadManager extends EventEmitter {
  constructor({ binDir, historyFile, defaultOutputDir, offlineDir, maxActive = 2, cookieProvider = null, userAgent = '' }) {
    super();
    this.binDir = binDir;
    this.ytdlp = path.join(binDir, 'yt-dlp.exe');
    this.ffmpeg = path.join(binDir, 'ffmpeg.exe');
    this.cookieProvider = cookieProvider;
    this.userAgent = userAgent;
    this.historyFile = historyFile;
    this.defaultOutputDir = defaultOutputDir;
    this.outputDir = defaultOutputDir;
    this.offlineDir = offlineDir || path.join(path.dirname(historyFile), 'offline');
    fs.mkdirSync(this.offlineDir, { recursive: true });
    this.maxActive = maxActive;
    this.jobs = new Map();
    this.order = [];
    this.queue = [];
    this.active = 0;
    this.procs = new Map();
    this.saveTimer = null;
    this.ytdlpVersion = '';
    this.loadHistory();
  }

  setOutputDir(dir) {
    if (dir && typeof dir === 'string') this.outputDir = dir;
  }

  setYtdlp(exePath) {
    if (exePath && fs.existsSync(exePath)) {
      this.ytdlp = exePath;
      this.ytdlpVersion = '';
    }
  }

  getJob(id) {
    return this.jobs.get(id) || null;
  }

  list() {
    return this.order.map((id) => this.jobs.get(id)).filter(Boolean);
  }

  loadHistory() {
    try {
      if (!fs.existsSync(this.historyFile)) return;
      const data = JSON.parse(fs.readFileSync(this.historyFile, 'utf8'));
      const jobs = Array.isArray(data) ? data : data.jobs;
      if (!Array.isArray(jobs)) return;
      for (const raw of jobs.slice(0, 100)) {
        if (!raw || !raw.id) continue;
        const job = {
          ...raw,
          status: ['preparing', 'queued', 'downloading', 'processing'].includes(raw.status)
            ? 'interrupted'
            : raw.status,
          speed: 0,
          eta: null,
        };
        if (job.status === 'completed') {
          const resolved = this.resolveJobFile(job);
          if (resolved) {
            job.filePath = resolved;
            job.fileName = path.basename(resolved);
          }
        }
        this.jobs.set(job.id, job);
        this.order.push(job.id);
      }
    } catch (err) {
      console.warn('[downloads] Could not read history:', err.message);
    }
  }

  scheduleSave() {
    if (this.saveTimer) clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => {
      this.saveTimer = null;
      this.saveHistory();
    }, 350);
  }

  saveHistory() {
    try {
      fs.mkdirSync(path.dirname(this.historyFile), { recursive: true });
      const jobs = this.list().slice(0, 100).map((job) => ({
        ...job,
        speed: 0,
        eta: null,
      }));
      fs.writeFileSync(this.historyFile, JSON.stringify({ jobs }, null, 2), 'utf8');
    } catch (err) {
      console.warn('[downloads] Could not save history:', err.message);
    }
  }

  emitJob(job) {
    this.scheduleSave();
    this.emit('update', { ...job });
  }

  async start(url, quality = 'best', options = {}) {
    const offline = Boolean(options.offline);
    const cleanQuality = QUALITY_SELECTORS[quality] ? quality : 'best';
    const id = crypto.randomUUID();
    const job = {
      id,
      url,
      offline,
      quality: cleanQuality,
      qualityLabel: offline ? `In-app · ${QUALITY_LABELS[cleanQuality]}` : QUALITY_LABELS[cleanQuality],
      title: 'Preparing download…',
      channel: '',
      thumbnail: '',
      duration: null,
      videoId: extractVideoId(url) || '',
      status: 'queued',
      progress: 0,
      downloadedBytes: 0,
      totalBytes: 0,
      speed: 0,
      eta: null,
      phase: 1,
      filePath: '',
      fileName: '',
      error: '',
      createdAt: Date.now(),
      startedAt: null,
      completedAt: null,
    };
    this.jobs.set(id, job);
    this.order.unshift(id);
    this.queue.push(id);
    this.emitJob(job);
    this.pump();
    return job;
  }

  pump() {
    while (this.active < this.maxActive && this.queue.length) {
      const id = this.queue.shift();
      const job = this.jobs.get(id);
      if (!job || job.status === 'cancelled') continue;
      this.runJob(job).catch((err) => {
        job.status = 'failed';
        job.error = err.message || String(err);
        this.emitJob(job);
      }).finally(() => {
        this.active -= 1;
        this.pump();
      });
      this.active += 1;
    }
  }

  setQueuedState(job) {
    if (job.status === 'queued') {
      job.status = 'preparing';
      job.startedAt = Date.now();
      this.emitJob(job);
    }
  }

  async runJob(job) {
    if (job.status === 'cancelled') return;
    this.setQueuedState(job);
    const outputDir = job.offline ? this.offlineDir : this.outputDir;
    fs.mkdirSync(outputDir, { recursive: true });

    const meta = await this.fetchMetadata(job);
    if (job.status === 'cancelled') return;
    if (meta) {
      job.title = meta.title || job.title;
      job.channel = meta.channel || '';
      job.thumbnail = meta.thumbnail || '';
      job.duration = meta.duration || null;
      job.videoId = meta.id || job.videoId;
      this.emitJob(job);
    } else {
      job.title = job.title === 'Preparing download…' ? 'YouTube video' : job.title;
    }

    if (job.status === 'cancelled') return;
    await this.download(job);
    if (job.status === 'failed' && /Requested format is not available/i.test(job.error || '')) {
      job.status = 'downloading';
      job.error = '';
      job.progress = 0;
      this.emitJob(job);
      await this.download(job, QUALITY_SELECTORS.best);
    }
  }

  async getCookieArgs() {
    try {
      const file = this.cookieProvider ? await this.cookieProvider() : '';
      return file && fs.existsSync(file) ? ['--cookies', file] : [];
    } catch {
      return [];
    }
  }

  async fetchMetadata(job) {
    const cookieArgs = await this.getCookieArgs();
    return new Promise((resolve) => {
      const args = [
        job.url,
        ...cookieArgs,
        ...PLAYER_CLIENT_ARGS,
        ...(this.userAgent ? ['--user-agent', this.userAgent] : []),
        '--dump-single-json',
        '--no-warnings',
        '--no-playlist',
        '--skip-download',
        '--socket-timeout',
        '15',
      ];
      let child;
      try {
        child = spawn(this.ytdlp, args, { windowsHide: true });
      } catch {
        resolve(null);
        return;
      }
      this.procs.set(job.id, child);
      let out = '';
      let err = '';
      let done = false;
      const timer = setTimeout(() => {
        if (done) return;
        done = true;
        killTree(child);
        this.procs.delete(job.id);
        resolve(null);
      }, 30000);

      child.stdout.on('data', (d) => {
        out += d.toString();
        if (out.length > 8_000_000) out = out.slice(-8_000_000);
      });
      child.stderr.on('data', (d) => {
        err += d.toString();
      });
      child.on('error', () => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        this.procs.delete(job.id);
        resolve(null);
      });
      child.on('close', () => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        this.procs.delete(job.id);
        try {
          let text = out.trim();
          const start = text.indexOf('{');
          if (start > 0) text = text.slice(start);
          const json = JSON.parse(text);
          resolve({
            id: json.id,
            title: json.title,
            channel: json.channel || json.uploader,
            thumbnail: json.thumbnail,
            duration: json.duration,
          });
        } catch {
          resolve(null);
        }
      });
    });
  }

  async download(job, selectorOverride = null) {
    const cookieArgs = await this.getCookieArgs();
    return new Promise((resolve) => {
      const outputDir = job.offline ? this.offlineDir : this.outputDir;
      const selector = selectorOverride || QUALITY_SELECTORS[job.quality] || QUALITY_SELECTORS.best;
      const isAudio = job.quality === 'audio';
      const outputTemplate = path.join(outputDir, '%(title)s [%(id)s].%(ext)s');
      const args = [
        job.url,
        ...cookieArgs,
        ...PLAYER_CLIENT_ARGS,
        ...(this.userAgent ? ['--user-agent', this.userAgent] : []),
        '--no-warnings',
        '--no-playlist',
        '--newline',
        '--no-quiet',
        '--windows-filenames',
        '--trim-filenames',
        '170',
        '--socket-timeout',
        '15',
        '--ffmpeg-location',
        this.ffmpeg,
        '-f',
        selector,
        '--progress-template',
        'download:PROGRESS|%(progress.status)s|%(progress.downloaded_bytes)s|%(progress.total_bytes)s|%(progress.total_bytes_estimate)s|%(progress.speed)s|%(progress.eta)s',
        '--print',
        'after_move:FILE|%(filepath)s',
        '-o',
        outputTemplate,
      ];
      if (isAudio) {
        args.push('-x', '--audio-format', 'mp3', '--audio-quality', '0');
      } else {
        args.push('--merge-output-format', 'mp4/mkv');
      }

      job.status = 'downloading';
      job.progress = 0;
      job.error = '';
      job.filePath = '';
      job.phase = 1;
      this.emitJob(job);

      let child;
      try {
        child = spawn(this.ytdlp, args, { windowsHide: true });
      } catch (err) {
        job.status = 'failed';
        job.error = err.message;
        this.emitJob(job);
        resolve();
        return;
      }
      this.procs.set(job.id, child);
      let errBuffer = '';

      const stdout = readline.createInterface({ input: child.stdout });
      stdout.on('line', (line) => {
        this.handleLine(job, stripAnsi(line));
      });
      const stderr = readline.createInterface({ input: child.stderr });
      stderr.on('line', (line) => {
        const clean = stripAnsi(line);
        if (clean.trim()) {
          errBuffer += `${clean}\n`;
          if (errBuffer.length > 12000) errBuffer = errBuffer.slice(-12000);
        }
        if (/^ERROR:/i.test(clean.trim())) {
          job.error = clean.trim().replace(/^ERROR:\s*/i, '');
        }
        if (/^\[Merger\]|^\[ExtractAudio\]|^\[VideoRemuxer\]/i.test(clean.trim())) {
          job.status = 'processing';
          job.progress = Math.max(job.progress, 99);
          this.emitJob(job);
        }
      });

      child.on('error', (err) => {
        this.procs.delete(job.id);
        job.status = 'failed';
        job.error = err.message;
        this.emitJob(job);
        resolve();
      });

      child.on('close', (code) => {
        this.procs.delete(job.id);
        if (job.cancelRequested || job.status === 'cancelled') {
          job.status = 'cancelled';
          job.speed = 0;
          job.eta = null;
          this.emitJob(job);
          resolve();
          return;
        }
        if (code === 0) {
          job.status = 'completed';
          job.progress = 100;
          job.speed = 0;
          job.eta = null;
          job.completedAt = Date.now();
          const resolved = this.resolveJobFile(job);
          if (resolved) {
            job.filePath = resolved;
            job.fileName = path.basename(resolved);
          } else {
            job.filePath = '';
            job.fileName = '';
          }
          this.emitJob(job);
          this.emit('completed', { ...job });
        } else {
          job.status = 'failed';
          job.speed = 0;
          job.eta = null;
          const lines = errBuffer.trim().split(/\r?\n/).filter(Boolean);
          const lastError = [...lines].reverse().find((l) => /^ERROR:/i.test(l));
          job.error = (lastError || job.error || `yt-dlp exited with code ${code}`).replace(/^ERROR:\s*/i, '');
          if (/403|Forbidden/i.test(job.error)) {
            job.error += ' — YouTube is blocking automated media downloads from this network (PO-token enforcement). Try again later, or play the video inside HexTube.';
          } else if (/Sign in to confirm|not a bot|HTTP Error 4\d\d/i.test(job.error)) {
            job.error += ' — Click retry, or choose a lower quality.';
          }
          this.emitJob(job);
        }
        resolve();
      });
    });
  }

  handleLine(job, line) {
    if (!line) return;
    if (line.startsWith('PROGRESS|')) {
      const parts = line.split('|');
      const status = parts[1];
      const downloaded = Number(parts[2]) || 0;
      const total = Number(parts[3]) || Number(parts[4]) || 0;
      const speed = Number(parts[5]) || 0;
      const eta = Number(parts[6]);
      job.downloadedBytes = downloaded;
      job.totalBytes = total;
      job.speed = speed;
      job.eta = Number.isFinite(eta) ? eta : null;
      if (total > 0) {
        job.progress = Math.min(99.4, Math.max(0, (downloaded / total) * 100));
      } else if (status === 'finished') {
        job.progress = 99.4;
      }
      if (status === 'finished') {
        job.status = 'processing';
        job.progress = Math.max(job.progress, 99);
      } else {
        job.status = 'downloading';
      }
      this.emitJob(job);
      return;
    }
    if (line.startsWith('FILE|')) {
      const file = line.slice(5).trim();
      if (file) {
        job.filePath = file;
        job.fileName = path.basename(file);
      }
      return;
    }
    if (line.startsWith('[download] Destination:')) {
      const file = line.slice('[download] Destination:'.length).trim();
      if (file) {
        job.filePath = file;
        job.fileName = path.basename(file);
        if (job.downloadedBytes > 0) job.phase += 1;
      }
      return;
    }
    const merge = line.match(/^\[Merger\] Merging formats into "(.+)"$/);
    if (merge) {
      job.status = 'processing';
      job.progress = Math.max(job.progress, 99);
      job.filePath = merge[1];
      job.fileName = path.basename(merge[1]);
      this.emitJob(job);
      return;
    }
    const extract = line.match(/^\[ExtractAudio\] Destination: (.+)$/);
    if (extract) {
      job.status = 'processing';
      job.progress = Math.max(job.progress, 99);
      job.filePath = extract[1].trim();
      job.fileName = path.basename(job.filePath);
      this.emitJob(job);
    }
  }

  resolveJobFile(job) {
    if (!job) return '';
    const dir = job.offline ? this.offlineDir : this.outputDir;
    if (job.filePath && fs.existsSync(job.filePath)) return job.filePath;
    const idFromPath = job.filePath && job.filePath.match(/\[([A-Za-z0-9_-]{11})\]/);
    const id = job.videoId || (idFromPath && idFromPath[1]);
    if (!id) return '';
    try {
      const match = fs.readdirSync(dir, { withFileTypes: true })
        .filter((entry) => entry.isFile() && !/\.(part|tmp|crdownload)$/i.test(entry.name))
        .map((entry) => entry.name)
        .find((name) => name.includes(`[${id}]`));
      return match ? path.join(dir, match) : '';
    } catch {
      return '';
    }
  }

  findNewestFile(job) {
    try {
      const dir = job.offline ? this.offlineDir : this.outputDir;
      const entries = fs.readdirSync(dir, { withFileTypes: true })
        .filter((e) => e.isFile())
        .map((e) => {
          const p = path.join(dir, e.name);
          return { p, mtime: fs.statSync(p).mtimeMs };
        })
        .sort((a, b) => b.mtime - a.mtime);
      const match = entries.find((e) => job.videoId && e.p.includes(`[${job.videoId}]`));
      return match?.p || '';
    } catch {
      return '';
    }
  }

  cancel(id) {
    const job = this.jobs.get(id);
    if (!job) return false;
    if (!['preparing', 'queued', 'downloading', 'processing'].includes(job.status)) return false;
    job.cancelRequested = true;
    const qIndex = this.queue.indexOf(id);
    if (qIndex >= 0) {
      this.queue.splice(qIndex, 1);
      job.status = 'cancelled';
      this.emitJob(job);
      return true;
    }
    job.status = 'cancelled';
    job.speed = 0;
    job.eta = null;
    this.emitJob(job);
    const proc = this.procs.get(id);
    if (proc) killTree(proc);
    return true;
  }

  retry(id) {
    const job = this.jobs.get(id);
    if (!job) return null;
    return this.start(job.url, job.quality, { offline: Boolean(job.offline) });
  }

  remove(id) {
    const job = this.jobs.get(id);
    if (!job) return false;
    if (['preparing', 'queued', 'downloading', 'processing'].includes(job.status)) {
      this.cancel(id);
    }
    this.jobs.delete(id);
    this.order = this.order.filter((x) => x !== id);
    this.scheduleSave();
    this.emit('removed', id);
    return true;
  }

  clearCompleted() {
    const removeIds = this.list()
      .filter((job) => ['completed', 'failed', 'cancelled', 'interrupted'].includes(job.status))
      .map((job) => job.id);
    for (const id of removeIds) this.remove(id);
    return removeIds;
  }

  async version() {
    if (this.ytdlpVersion) return this.ytdlpVersion;
    return new Promise((resolve) => {
      const child = spawn(this.ytdlp, ['--version'], { windowsHide: true });
      let out = '';
      let done = false;
      const finish = (value) => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        resolve(value);
      };
      child.stdout.on('data', (d) => { out += d.toString(); });
      child.on('close', () => {
        this.ytdlpVersion = out.trim();
        finish(this.ytdlpVersion);
      });
      child.on('error', () => finish(''));
      const timer = setTimeout(() => { try { child.kill(); } catch {} finish(''); }, 8000);
    });
  }

  formatBytes(bytes) {
    return formatBytes(bytes);
  }

  shutdown() {
    for (const proc of this.procs.values()) killTree(proc);
    this.saveHistory();
  }
}

function killTree(child) {
  if (!child || !child.pid) return;
  try {
    if (process.platform === 'win32') {
      spawn('taskkill', ['/pid', String(child.pid), '/f', '/t'], { windowsHide: true, stdio: 'ignore' });
    } else {
      child.kill('SIGKILL');
    }
  } catch {
    try { child.kill(); } catch {}
  }
}

function extractVideoId(url) {
  try {
    const u = new URL(url);
    if (u.hostname === 'youtu.be') return u.pathname.split('/').filter(Boolean)[0] || null;
    const host = u.hostname.toLowerCase();
    const isYouTube = host === 'youtube.com' || host.endsWith('.youtube.com')
      || host === 'youtube-nocookie.com' || host.endsWith('.youtube-nocookie.com');
    if (isYouTube) {
      if (u.pathname === '/watch') return u.searchParams.get('v');
      const parts = u.pathname.split('/').filter(Boolean);
      if (['shorts', 'live', 'embed'].includes(parts[0])) return parts[1] || null;
    }
  } catch {}
  return null;
}

module.exports = {
  DownloadManager,
  QUALITY_LABELS,
  QUALITY_SELECTORS,
  extractVideoId,
  formatBytes,
};
