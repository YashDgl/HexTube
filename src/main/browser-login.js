'use strict';

// Google blocks sign-in inside Electron's embedded Chromium ("This browser or
// app may not be secure"). Instead of fighting Google's fingerprinting, we hand
// authentication to a real Edge/Chrome window, read the resulting YouTube
// cookies over the DevTools protocol, and copy them into the app's session.
//
// Device Bound Session Credentials (DBSC) would make those cookies useless
// outside the browser that created them, so the helper is launched with DBSC
// disabled. The helper profile is temporary and is removed afterwards.

const { app } = require('electron');
const { spawn, execFileSync } = require('node:child_process');
const fs = require('node:fs');
const http = require('node:http');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');

const SIGN_IN_TIMEOUT_MS = 5 * 60 * 1000;
const ENDPOINT_TIMEOUT_MS = 20 * 1000;
const COOKIE_POLL_MS = 900;
const CDP_TIMEOUT_MS = 5000;
const CLEANUP_TIMEOUT_MS = 8000;

const AUTH_COOKIE_NAMES = new Set([
  'SAPISID',
  'APISID',
  'SID',
  'HSID',
  'SSID',
  '__Secure-1PSID',
  '__Secure-3PSID',
  '__Secure-1PAPISID',
  '__Secure-3PAPISID',
  'LOGIN_INFO',
]);

let activeJob = null;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function debug(...args) {
  if (process.env.YT_LOGIN_DEBUG) console.log('[browser-login]', ...args);
}

function findBrowser() {
  const env = process.env;
  const programFiles = env.ProgramFiles || 'C:\\Program Files';
  const programFilesX86 = env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)';
  const localAppData = env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');

  // Edge is present on every supported Windows install. Chrome is a fallback.
  const candidates = [
    { name: 'Microsoft Edge', path: path.join(programFilesX86, 'Microsoft', 'Edge', 'Application', 'msedge.exe') },
    { name: 'Microsoft Edge', path: path.join(programFiles, 'Microsoft', 'Edge', 'Application', 'msedge.exe') },
    { name: 'Microsoft Edge', path: path.join(localAppData, 'Microsoft', 'Edge', 'Application', 'msedge.exe') },
    { name: 'Google Chrome', path: path.join(programFiles, 'Google', 'Chrome', 'Application', 'chrome.exe') },
    { name: 'Google Chrome', path: path.join(programFilesX86, 'Google', 'Chrome', 'Application', 'chrome.exe') },
    { name: 'Google Chrome', path: path.join(localAppData, 'Google', 'Chrome', 'Application', 'chrome.exe') },
  ];

  return candidates.find((candidate) => {
    try {
      return fs.existsSync(candidate.path);
    } catch {
      return false;
    }
  }) || null;
}

function freePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.unref();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });
}

function requestJson(port, pathname) {
  return new Promise((resolve, reject) => {
    const req = http.get({
      host: '127.0.0.1',
      port,
      path: pathname,
      timeout: 3000,
    }, (res) => {
      let body = '';
      res.setEncoding('utf8');
      res.on('data', (chunk) => {
        body += chunk;
        if (body.length > 1024 * 1024) req.destroy(new Error('response too large'));
      });
      res.on('end', () => {
        try {
          resolve(JSON.parse(body));
        } catch (err) {
          reject(new Error(`Unexpected response from the sign-in browser (${res.statusCode}).`));
        }
      });
    });
    req.on('error', reject);
    req.on('timeout', () => req.destroy(new Error('Timed out contacting the sign-in browser.')));
  });
}

class CdpConnection {
  constructor(url) {
    this.url = url;
    this.ws = null;
    this.nextId = 1;
    this.pending = new Map();
    this.closed = false;
  }

  async open() {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) return;
    this.close();
    this.closed = false;
    const ws = new WebSocket(this.url);
    this.ws = ws;

    await new Promise((resolve, reject) => {
      let settled = false;
      const finish = (err) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        if (err) reject(err);
        else resolve();
      };
      const timer = setTimeout(() => finish(new Error('Timed out connecting to the sign-in browser.')), CDP_TIMEOUT_MS);
      ws.addEventListener('open', () => finish(), { once: true });
      ws.addEventListener('error', () => finish(new Error('Could not talk to the sign-in browser.')), { once: true });
      ws.addEventListener('close', () => {
        this.closed = true;
        for (const entry of this.pending.values()) {
          clearTimeout(entry.timer);
          entry.reject(new Error('The sign-in browser connection closed.'));
        }
        this.pending.clear();
        finish(new Error('The sign-in browser connection closed.'));
      });
      ws.addEventListener('message', (event) => this.onMessage(event));
      ws.addEventListener('close', () => this.onClose());
    });
  }

  onMessage(event) {
    let message;
    try {
      message = JSON.parse(event.data);
    } catch {
      return;
    }
    if (!message || !message.id) return;
    const entry = this.pending.get(message.id);
    if (!entry) return;
    this.pending.delete(message.id);
    clearTimeout(entry.timer);
    if (message.error) entry.reject(new Error(message.error.message || 'DevTools protocol error.'));
    else entry.resolve(message.result || {});
  }

  onClose() {
    this.closed = true;
  }

  send(method, params = {}) {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
      return Promise.reject(new Error('The sign-in browser is not connected.'));
    }
    const id = this.nextId;
    this.nextId += 1;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error('Timed out waiting for the sign-in browser.'));
      }, CDP_TIMEOUT_MS);
      this.pending.set(id, { resolve, reject, timer });
      try {
        this.ws.send(JSON.stringify({ id, method, params }));
      } catch (err) {
        clearTimeout(timer);
        this.pending.delete(id);
        reject(err);
      }
    });
  }

  close() {
    this.closed = true;
    for (const entry of this.pending.values()) {
      clearTimeout(entry.timer);
      entry.reject(new Error('The sign-in browser connection closed.'));
    }
    this.pending.clear();
    if (this.ws) {
      try {
        this.ws.close();
      } catch {}
      this.ws = null;
    }
  }
}

function isYoutubeDomain(domain) {
  const d = String(domain || '').replace(/^\./, '').toLowerCase();
  return d === 'youtube.com' || d.endsWith('.youtube.com');
}

function isGoogleDomain(domain) {
  const d = String(domain || '').replace(/^\./, '').toLowerCase();
  return d === 'google.com' || d.endsWith('.google.com');
}

function isAuthDomain(domain) {
  return isYoutubeDomain(domain) || isGoogleDomain(domain);
}

function hasYoutubeSession(cookies) {
  const youtube = cookies.filter((cookie) => isYoutubeDomain(cookie.domain));
  const names = new Set(youtube.map((cookie) => cookie.name));
  // LOGIN_INFO is cleared when YouTube rotates/ends a session, while stale
  // *PAPISID cookies can survive sign-out. Require both signals.
  return names.has('LOGIN_INFO')
    && (names.has('SAPISID') || names.has('__Secure-1PAPISID') || names.has('__Secure-3PAPISID'));
}

function cookieUrl(cookie) {
  const host = String(cookie.domain || '').replace(/^\./, '');
  const scheme = cookie.secure ? 'https' : 'http';
  let cookiePath = cookie.path || '/';
  if (!cookiePath.startsWith('/')) cookiePath = `/${cookiePath}`;
  return `${scheme}://${host}${cookiePath}`;
}

function mapSameSite(value) {
  if (value === 'Strict') return 'strict';
  if (value === 'Lax') return 'lax';
  if (value === 'None') return 'no_restriction';
  return 'unspecified';
}

async function clearAuthCookies(ses) {
  let existing = [];
  try {
    existing = await ses.cookies.get({});
  } catch {
    return;
  }
  for (const cookie of existing) {
    if (!isAuthDomain(cookie.domain)) continue;
    try {
      await ses.cookies.remove(cookieUrl(cookie), cookie.name);
    } catch {}
  }
}

async function importCookies(ses, cookies) {
  const usable = cookies.filter((cookie) => {
    if (!cookie || !cookie.name || !isAuthDomain(cookie.domain)) return false;
    if (cookie.partitionKey) return false;
    if (Number.isFinite(cookie.expires) && cookie.expires > 0 && cookie.expires * 1000 < Date.now()) return false;
    return true;
  });

  let count = 0;
  let failed = 0;
  for (const cookie of usable) {
    const details = {
      url: cookieUrl(cookie),
      name: cookie.name,
      value: String(cookie.value == null ? '' : cookie.value),
      path: cookie.path || '/',
      secure: Boolean(cookie.secure),
      httpOnly: Boolean(cookie.httpOnly),
      sameSite: mapSameSite(cookie.sameSite),
    };

    // __Host- cookies must not specify a domain.
    if (!cookie.name.startsWith('__Host-')) {
      details.domain = cookie.domain;
    }
    if (Number.isFinite(cookie.expires) && cookie.expires > 0) {
      details.expirationDate = cookie.expires;
    }

    try {
      await ses.cookies.set(details);
      count += 1;
    } catch {
      failed += 1;
    }
  }

  let youtubeCookies = [];
  try {
    youtubeCookies = await ses.cookies.get({ domain: 'youtube.com' });
  } catch {}
  return {
    count,
    failed,
    hasYoutubeSession: hasYoutubeSession(youtubeCookies),
    authCookieCount: youtubeCookies.filter((cookie) => AUTH_COOKIE_NAMES.has(cookie.name)).length,
  };
}

function normalizeSignInUrl(rawUrl) {
  try {
    const url = new URL(String(rawUrl || 'https://accounts.google.com/ServiceLogin?service=youtube'));
    if (!/^https?:$/.test(url.protocol)) throw new Error('bad protocol');
    if (url.hostname === 'accounts.youtube.com') return url.toString();
    if (url.hostname !== 'accounts.google.com') {
      return 'https://accounts.google.com/ServiceLogin?service=youtube&continue=https%3A%2F%2Fwww.youtube.com%2F';
    }
    // Leave non-sign-in Google pages untouched (account chooser, OAuth, etc.).
    if (!/signin|servicelogin/i.test(url.pathname)) return url.toString();
    if (!url.searchParams.has('service')) url.searchParams.set('service', 'youtube');
    if (!url.searchParams.has('continue')) {
      url.searchParams.set('continue', 'https://www.youtube.com/');
    }
    return url.toString();
  } catch {
    return 'https://accounts.google.com/ServiceLogin?service=youtube&continue=https%3A%2F%2Fwww.youtube.com%2F';
  }
}

class BrowserSignIn {
  constructor(authUrl, ses, options = {}) {
    this.authUrl = normalizeSignInUrl(authUrl);
    this.ses = ses;
    this.onStatus = typeof options.onStatus === 'function' ? options.onStatus : null;
    this.browser = findBrowser();
    this.profileDir = path.join(
      os.tmpdir(),
      `youtube-desktop-signin-${process.pid}-${Date.now()}`
    );
    this.port = 0;
    this.child = null;
    this.cdp = null;
    this.cancelled = false;
    this.cancelReason = '';
    this.exited = false;
    this.spawnError = null;
    this.lastCookies = [];
    this.loggedTargets = false;
    this.testCookies = Array.isArray(options.__testCookies) ? options.__testCookies : null;

    this.promise = null;
  }

  status(name) {
    try {
      this.onStatus?.(name);
    } catch {}
  }

  launchArgs() {
    return [
      `--user-data-dir=${this.profileDir}`,
      `--remote-debugging-port=${this.port}`,
      '--remote-allow-origins=*',
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-sync',
      // Keep Google's session cookies portable (the app's Chromium does not
      // share the helper browser's hardware-bound key).
      '--disable-features=DeviceBoundSessions',
      '--window-size=720,860',
      '--new-window',
      this.authUrl,
    ];
  }

  async run() {
    if (!this.browser) {
      return {
        ok: false,
        cancelled: false,
        error: 'Google sign-in needs Microsoft Edge or Google Chrome. Install Edge, then try again.',
      };
    }

    this.status('opening');
    try {
      this.port = await freePort();
      fs.mkdirSync(this.profileDir, { recursive: true });
      debug('launching', this.browser.name, this.browser.path);
      debug('profile', this.profileDir, 'port', this.port);
      this.child = spawn(this.browser.path, this.launchArgs(), {
        stdio: 'ignore',
        windowsHide: false,
      });
      this.child.once('error', (err) => {
        this.spawnError = err;
      });
      this.child.once('exit', () => {
        this.exited = true;
      });

      const endpoint = await this.waitForEndpoint();
      if (!endpoint) {
        if (this.spawnError) throw this.spawnError;
        if (this.cancelled) return { ok: false, cancelled: true, reason: this.cancelReason || 'cancelled' };
        throw new Error(`Could not start ${this.browser.name}. Close any open sign-in windows and try again.`);
      }

      this.cdp = new CdpConnection(endpoint.webSocketDebuggerUrl);
      await this.cdp.open();
      debug('connected', endpoint.Browser);
      if (this.testCookies) {
        await this.cdp.send('Storage.setCookies', { cookies: this.testCookies });
        debug('seeded test cookies', this.testCookies.length);
      }
      this.status('waiting');

      const cookies = await this.waitForSession();
      if (!cookies) {
        return {
          ok: false,
          cancelled: true,
          reason: this.cancelReason || (this.exited ? 'closed' : 'cancelled'),
        };
      }

      this.status('importing');
      await clearAuthCookies(this.ses);
      const imported = await importCookies(this.ses, cookies);
      debug('imported', imported.count, 'failed', imported.failed, 'session', imported.hasYoutubeSession);
      try {
        await this.ses.cookies.flushStore();
      } catch {}

      if (!imported.hasYoutubeSession) {
        return {
          ok: false,
          cancelled: false,
          error: 'The browser finished signing in, but the YouTube session could not be copied. Please try again.',
          detail: imported,
        };
      }

      return {
        ok: true,
        browser: this.browser.name,
        imported,
        cookies: imported.count,
        failed: imported.failed,
      };
    } catch (err) {
      if (this.cancelled) {
        return { ok: false, cancelled: true, reason: this.cancelReason || 'cancelled' };
      }
      return {
        ok: false,
        cancelled: false,
        error: String(err && err.message ? err.message : err),
      };
    } finally {
      await this.terminateBrowser();
      this.removeProfile();
    }
  }

  async waitForEndpoint() {
    const deadline = Date.now() + ENDPOINT_TIMEOUT_MS;
    while (Date.now() < deadline) {
      if (this.cancelled || this.exited) return null;
      try {
        return await requestJson(this.port, '/json/version');
      } catch {
        await sleep(250);
      }
    }
    return null;
  }

  async waitForSession() {
    const deadline = Date.now() + SIGN_IN_TIMEOUT_MS;
    let emptyPagePolls = 0;
    while (Date.now() < deadline) {
      if (this.cancelled) {
        this.cancelReason = this.cancelReason || 'cancelled';
        return null;
      }
      if (this.exited) {
        // The user may have closed the browser immediately after signing in.
        if (this.lastCookies.length && hasYoutubeSession(this.lastCookies)) {
          return this.lastCookies;
        }
        this.cancelReason = 'closed';
        return null;
      }

      try {
        if (!this.cdp || this.cdp.closed) {
          await this.cdp?.open();
        }
        const result = await this.cdp.send('Storage.getCookies', {});
        const cookies = Array.isArray(result.cookies) ? result.cookies : [];
        if (cookies.length) this.lastCookies = cookies;
        if (hasYoutubeSession(cookies)) {
          debug('youtube session detected');
          return cookies;
        }

        // Edge can keep running after its last window closes. Treat the loss
        // of any Google/YouTube page as a cancellation instead of waiting for
        // the full timeout.
        try {
          const targets = await this.cdp.send('Target.getTargets', {});
          const relevant = (targets.targetInfos || []).filter((target) => {
            if (target.type !== 'page') return false;
            try {
              const host = new URL(target.url).hostname.toLowerCase();
              return host.endsWith('google.com') || host.endsWith('youtube.com');
            } catch {
              return false;
            }
          });
          if (!relevant.length) {
            emptyPagePolls += 1;
            if (emptyPagePolls >= 3) {
              debug('no sign-in pages left');
              this.cancelReason = 'closed';
              return null;
            }
          } else {
            emptyPagePolls = 0;
            if (!this.loggedTargets) {
              this.loggedTargets = true;
              debug('sign-in pages', relevant.map((target) => target.url).join(', '));
            }
          }
        } catch (err) {
          debug('page check failed', err && err.message ? err.message : err);
        }
      } catch (err) {
        debug('cookie poll failed', err && err.message ? err.message : err);
        try {
          this.cdp?.close();
        } catch {}
      }

      await sleep(COOKIE_POLL_MS);
    }
    this.cancelReason = 'timeout';
    return null;
  }

  cancel(reason = 'cancelled') {
    if (this.cancelled) return;
    this.cancelled = true;
    this.cancelReason = this.cancelReason || reason;
    debug('cancelled', this.cancelReason);
    try {
      this.cdp?.close();
    } catch {}
  }

  async terminateBrowser() {
    debug('terminating browser');
    try {
      this.cdp?.close();
    } catch {}
    this.cdp = null;

    const child = this.child;
    this.child = null;
    if (child && child.pid) {
      try {
        execFileSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], {
          stdio: 'ignore',
          windowsHide: true,
          timeout: CLEANUP_TIMEOUT_MS,
        });
      } catch {}
      const deadline = Date.now() + 3000;
      while (!this.exited && Date.now() < deadline) {
        await sleep(100);
      }
    }
    debug('browser terminated');
  }

  removeProfile() {
    if (process.env.YT_KEEP_SIGNIN_PROFILE) {
      debug('kept profile', this.profileDir);
      return;
    }
    debug('removing profile');
    fs.promises.rm(this.profileDir, {
      recursive: true,
      force: true,
      maxRetries: 8,
      retryDelay: 200,
    }).then(() => {
      debug('removed profile');
    }).catch((err) => {
      debug('could not remove profile', err && err.message ? err.message : err);
    });
  }
}

function beginBrowserSignIn(authUrl, ses, options = {}) {
  if (activeJob) return activeJob.promise;
  const job = new BrowserSignIn(authUrl, ses, options);
  activeJob = job;
  job.promise = job.run()
    .then((result) => {
      debug('result', JSON.stringify(result));
      return result;
    })
    .finally(() => {
      if (activeJob === job) activeJob = null;
      debug('job finished');
    });
  return job.promise;
}

function cancelBrowserSignIn(reason = 'cancelled') {
  if (activeJob) activeJob.cancel(reason);
}

function forceStopBrowserSignIn() {
  const job = activeJob;
  if (!job) return;
  job.cancel('quit');
  try {
    job.cdp?.close();
  } catch {}
  if (job.child && job.child.pid) {
    try {
      execFileSync('taskkill', ['/PID', String(job.child.pid), '/T', '/F'], {
        stdio: 'ignore',
        windowsHide: true,
        timeout: CLEANUP_TIMEOUT_MS,
      });
    } catch {}
  }
  if (!process.env.YT_KEEP_SIGNIN_PROFILE) {
    try {
      fs.rmSync(job.profileDir, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 });
    } catch {}
  }
}

function isBrowserSignInRunning() {
  return Boolean(activeJob);
}

module.exports = {
  beginBrowserSignIn,
  cancelBrowserSignIn,
  forceStopBrowserSignIn,
  isBrowserSignInRunning,
  importCookies,
  clearAuthCookies,
  findBrowser,
  hasYoutubeSession,
};
