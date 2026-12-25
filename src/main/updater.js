'use strict';

const { app, net } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');

const REPO = 'YashDgl/HexTube';
const API_URL = `https://api.github.com/repos/${REPO}/releases/latest`;
const CHECK_INTERVAL = 6 * 60 * 60 * 1000;

function isNewer(remote, local) {
  const parse = (v) => String(v || '').replace(/^v/i, '').split(/[.-]/).map((n) => Number(n) || 0);
  const a = parse(remote);
  const b = parse(local);
  for (let i = 0; i < 3; i += 1) {
    if ((a[i] || 0) > (b[i] || 0)) return true;
    if ((a[i] || 0) < (b[i] || 0)) return false;
  }
  return false;
}

function stateFile() {
  return path.join(app.getPath('userData'), 'updater.json');
}

function readState() {
  try { return JSON.parse(fs.readFileSync(stateFile(), 'utf8')); } catch { return {}; }
}

function writeState(state) {
  try { fs.writeFileSync(stateFile(), JSON.stringify(state), 'utf8'); } catch {}
}

async function check({ force = false, autoCheck = true } = {}) {
  if (!force && (!autoCheck || !net.isOnline())) return null;
  const state = readState();
  if (!force && state.lastCheck && Date.now() - state.lastCheck < CHECK_INTERVAL) return null;
  writeState({ ...state, lastCheck: Date.now() });
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const res = await fetch(API_URL, {
      signal: controller.signal,
      headers: { Accept: 'application/vnd.github+json', 'User-Agent': `HexTube/${app.getVersion()}` },
    });
    if (!res.ok) return null;
    const data = await res.json();
    const version = String(data.tag_name || '').replace(/^v/i, '');
    if (!isNewer(version, app.getVersion()) || data.draft) return null;
    const asset = (data.assets || []).find((a) => a.name === `HexTube-Setup-${version}.exe`);
    if (!asset) return null;
    return {
      version,
      tag: data.tag_name,
      url: asset.browser_download_url,
      digest: asset.digest || '',
      size: asset.size || 0,
      notes: data.html_url || '',
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function download(release) {
  const dir = path.join(os.tmpdir(), 'hextube-updates');
  fs.mkdirSync(dir, { recursive: true });
  const target = path.join(dir, `HexTube-Setup-${release.version}.exe`);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10 * 60 * 1000);
  try {
    const res = await fetch(release.url, {
      signal: controller.signal,
      headers: { 'User-Agent': `HexTube/${app.getVersion()}` },
    });
    if (!res.ok || !res.body) throw new Error(`Download failed (${res.status})`);
    const chunks = [];
    for await (const chunk of res.body) chunks.push(Buffer.from(chunk));
    const buffer = Buffer.concat(chunks);
    const expected = String(release.digest || '').replace(/^sha256:/i, '').toLowerCase();
    if (expected && crypto.createHash('sha256').update(buffer).digest('hex') !== expected) {
      throw new Error('Update checksum mismatch — installation aborted');
    }
    fs.writeFileSync(target, buffer);
    return target;
  } finally {
    clearTimeout(timer);
  }
}

function installAndRestart(setupPath) {
  const installDir = path.join(app.getPath('localAppData'), 'Programs', 'HexTube', 'HexTube.exe');
  const launchExe = fs.existsSync(installDir) ? installDir : process.execPath;
  const script = path.join(os.tmpdir(), `hextube-update-${Date.now()}.cmd`);
  const lines = [
    '@echo off',
    'timeout /t 2 /nobreak >nul',
    'taskkill /IM HexTube.exe /F >nul 2>&1',
    `start "" /wait "${setupPath}" /S`,
    `start "" "${launchExe}"`,
    `del "%~f0" >nul 2>&1`,
  ];
  fs.writeFileSync(script, lines.join('\r\n'), 'utf8');
  const child = spawn('cmd.exe', ['/c', script], {
    detached: true,
    stdio: 'ignore',
    windowsHide: true,
  });
  child.unref();
  app.quit();
}

module.exports = { check, download, installAndRestart, isNewer };
