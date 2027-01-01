'use strict';

// HexTube crash supervisor. Runs hidden via Windows Task Scheduler.
// Relaunches HexTube if it exits unexpectedly, but respects intentional closes
// (main.js writes intentional-exit.flag on a normal quit).
const { spawn, spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');

const APPDATA = path.join(os.homedir(), 'AppData', 'Roaming', 'HexTube');
const EXE = path.join(os.homedir(), 'AppData', 'Local', 'Programs', 'HexTube', 'HexTube.exe');
const SHORTCUT = path.join(os.homedir(), 'Desktop', 'HexTube.lnk');
const FLAG = path.join(APPDATA, 'intentional-exit.flag');
const CRASH_LOG = path.join(APPDATA, 'hextube-crash.log');
const LOG = path.join(APPDATA, 'supervisor.log');
const LOCK = path.join(os.tmpdir(), 'hextube-supervisor.lock');
const INTERVAL = 3000;
const INTENTIONAL_WINDOW = 20000;

function claimSingleInstance() {
  try {
    if (fs.existsSync(LOCK)) {
      const raw = fs.readFileSync(LOCK, 'utf8').trim();
      const [pid, at] = raw.split('|');
      const alive = pid && Number(pid) !== process.pid && /hextube|node/i.test(
        spawnSync('tasklist.exe', ['/FI', `PID eq ${pid}`, '/NH', '/FO', 'CSV'], {
          encoding: 'utf8', timeout: 5000, windowsHide: true,
        }).stdout || ''
      ) ? true : false;
      if (alive && Number(at) && Date.now() - Number(at) < 120000) return false;
    }
  } catch {}
  try { fs.writeFileSync(LOCK, `${process.pid}|${Date.now()}`, 'utf8'); } catch {}
  return true;
}

if (!claimSingleInstance()) {
  log('SUPERVISOR_ALREADY_RUNNING — exiting duplicate');
  process.exit(0);
}

function log(msg) {
  try {
    fs.mkdirSync(APPDATA, { recursive: true });
    fs.appendFileSync(LOG, `[${new Date().toISOString()}] ${msg}\r\n`, 'utf8');
  } catch {}
}

function isRunning() {
  try {
    const res = spawnSync('tasklist.exe', ['/FI', 'IMAGENAME eq HexTube.exe', '/NH', '/FO', 'CSV'], {
      encoding: 'utf8', timeout: 10000, windowsHide: true,
    });
    return /hextube\.exe/i.test(res.stdout || '');
  } catch { return false; }
}

function wasIntentional() {
  try {
    if (!fs.existsSync(FLAG)) return false;
    const at = Number(fs.readFileSync(FLAG, 'utf8').trim());
    return Boolean(at && Date.now() - at < INTENTIONAL_WINDOW);
  } catch { return false; }
}

function launch() {
  let recentCrash = '';
  try {
    if (fs.existsSync(CRASH_LOG)) {
      const text = fs.readFileSync(CRASH_LOG, 'utf8').trim().split(/\r?\n/).slice(-4).join(' | ');
      recentCrash = text;
    }
  } catch {}
  log(`RELAUNCH HexTube after unexpected exit${recentCrash ? ' | ' + recentCrash.slice(0, 300) : ''}`);
  try {
    if (fs.existsSync(EXE)) {
      spawn(EXE, [], { detached: true, stdio: 'ignore', windowsHide: false }).unref();
    } else if (fs.existsSync(SHORTCUT)) {
      spawn('rundll32.exe', ['shell32.dll,ShellExec_RunDLL', `"${SHORTCUT}"`], {
        detached: true, stdio: 'ignore', windowsHide: true,
      }).unref();
    }
  } catch (e) { log('LAUNCH_FAILED ' + e.message); }
}

log('SUPERVISOR_START');
setInterval(() => {
  if (isRunning()) return;
  if (wasIntentional()) {
    log('Intentional close detected — no relaunch');
    return;
  }
  launch();
}, INTERVAL);
