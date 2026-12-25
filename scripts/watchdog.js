'use strict';

// Standalone monitor that does NOT depend on OpenCode.
// Runs `npm run ui-check` + `npm run signed-in-check` every 6 hours via Windows
// Task Scheduler, applies newer GitHub releases (SHA-256 verified), and logs
// diagnostics if YouTube breaks something.
const { spawnSync, spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');

const PROJECT = path.join(__dirname, '..');
const APPDATA = path.join(os.homedir(), 'AppData', 'Roaming', 'HexTube');
const INSTALLED_EXE = path.join(os.homedir(), 'AppData', 'Local', 'Programs', 'HexTube', 'HexTube.exe');
const SHORTCUT = path.join(os.homedir(), 'Desktop', 'HexTube.lnk');
const LOG = path.join(APPDATA, 'watchdog.log');
const REPORT = path.join(APPDATA, 'watchdog-report.json');
const RELEASES_API = 'https://api.github.com/repos/YashDgl/HexTube/releases/latest';

function log(message) {
  try {
    fs.mkdirSync(APPDATA, { recursive: true });
    fs.appendFileSync(LOG, `[${new Date().toISOString()}] ${message}\r\n`, 'utf8');
  } catch {}
}

function runNpm(script) {
  const res = spawnSync('npm.cmd', ['run', script], {
    cwd: PROJECT,
    encoding: 'utf8',
    maxBuffer: 8 * 1024 * 1024,
    timeout: 6 * 60 * 1000,
    windowsHide: true,
  });
  return res;
}

function readTmpJson(name) {
  try {
    return JSON.parse(fs.readFileSync(path.join(os.tmpdir(), name), 'utf8'));
  } catch { return null; }
}

function parseVersion(v) {
  return String(v || '0').replace(/^v/i, '').split(/[.-]/).map((n) => Number(n) || 0);
}
function isNewer(remote, local) {
  const a = parseVersion(remote);
  const b = parseVersion(local);
  for (let i = 0; i < 3; i += 1) {
    if ((a[i] || 0) > (b[i] || 0)) return true;
    if ((a[i] || 0) < (b[i] || 0)) return false;
  }
  return false;
}

function installedVersion() {
  if (fs.existsSync(INSTALLED_EXE)) {
    const res = spawnSync('powershell.exe', [
      '-NoProfile', '-Command',
      `(Get-Item '${INSTALLED_EXE}').VersionInfo.ProductVersion`,
    ], { encoding: 'utf8', timeout: 15000, windowsHide: true });
    const found = String(res.stdout || '').trim().match(/\d+\.\d+\.\d+/);
    if (found) return found[0];
  }
  try {
    const pkg = JSON.parse(fs.readFileSync(path.join(PROJECT, 'package.json'), 'utf8'));
    return String(pkg.version || '0');
  } catch { return '0'; }
}

async function applyNewerRelease() {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10000);
  let release;
  try {
    const res = await fetch(RELEASES_API, {
      signal: controller.signal,
      headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'HexTube-Watchdog' },
    });
    if (!res.ok) return;
    release = await res.json();
  } catch { return; } finally { clearTimeout(timer); }

  const version = String(release.tag_name || '').replace(/^v/i, '');
  if (!version || release.draft || !isNewer(version, installedVersion())) return;
  const asset = (release.assets || []).find((a) => a.name === `HexTube-Setup-${version}.exe`);
  if (!asset) return;

  const expected = String(asset.digest || '').replace(/^sha256:/i, '').toLowerCase();
  const target = path.join(os.tmpdir(), `HexTube-Setup-${version}.exe`);
  const dl = spawnSync('powershell.exe', [
    '-NoProfile', '-WindowStyle', 'Hidden', '-Command',
    `Invoke-WebRequest -Uri '${asset.browser_download_url}' -OutFile '${target}'; ` +
    `if ((Get-FileHash '${target}' -Algorithm SHA256).Hash.ToLowerInvariant() -ne '${expected}') { throw 'checksum mismatch' }`,
  ], { encoding: 'utf8', timeout: 10 * 60 * 1000, windowsHide: true });
  if (dl.status !== 0) {
    log(`UPDATE_FAILED ${version}: download or checksum verification failed`);
    return;
  }
  spawnSync('taskkill.exe', ['/IM', 'HexTube.exe', '/F'], { windowsHide: true });
  const inst = spawnSync(target, ['/S'], { windowsHide: true, timeout: 5 * 60 * 1000 });
  if (inst.status !== 0) {
    log(`UPDATE_FAILED ${version}: installer exited ${inst.status}`);
    return;
  }
  log(`INSTALLED ${version}`);
  if (fs.existsSync(INSTALLED_EXE)) {
    spawn(INSTALLED_EXE, [], { detached: true, stdio: 'ignore', windowsHide: false }).unref();
  } else if (fs.existsSync(SHORTCUT)) {
    spawn('rundll32.exe', ['shell32.dll,ShellExec_RunDLL', `"${SHORTCUT}"`], { detached: true, stdio: 'ignore', windowsHide: true }).unref();
  }
}

(async () => {
  const ui = runNpm('ui-check');
  const signedIn = runNpm('signed-in-check');
  const uiResult = readTmpJson('hextube-ui-check.json');
  const signedResult = readTmpJson('hextube-signed-in-check.json');
  const ok = Boolean(uiResult && uiResult.ok && signedResult && signedResult.ok);
  const verdict = { ok, at: new Date().toISOString(), ui: uiResult, signedIn: signedResult };
  fs.writeFileSync(REPORT, JSON.stringify(verdict, null, 2), 'utf8');
  log(`CHECK ${ok ? 'OK' : 'FAILED'} ui=${JSON.stringify(uiResult && uiResult.issues)} signedIn=${JSON.stringify(signedResult)}`);

  try { await applyNewerRelease(); } catch (e) { log(`UPDATE_ERROR ${e.message}`); }
})();
