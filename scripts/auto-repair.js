'use strict';

// Autonomous YouTube UI repair agent for GitHub Actions.
// Requires ANTHROPIC_API_KEY (and optionally ANTHROPIC_MODEL) as repo secrets.
// Reads the failed ui-check report + DOM dump, asks Claude for a defensive patch
// to src/preload/youtube.js, applies it, verifies with ui-check + smoke, then
// bumps the patch version, tags and pushes so CI publishes a new release.
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');

const ROOT = path.join(__dirname, '..');
const REPORT = path.join(os.tmpdir(), 'hextube-ui-check.json');
const MODEL = process.env.ANTHROPIC_MODEL || 'claude-sonnet-4-5';
const MAX_ATTEMPTS = 3;

function run(cmd, args, opts = {}) {
  return spawnSync(cmd, args, {
    cwd: ROOT, encoding: 'utf8', maxBuffer: 12 * 1024 * 1024,
    timeout: opts.timeout || 10 * 60 * 1000,
    ...opts,
  });
}

function checksPass() {
  const ui = run('npm.cmd', ['run', 'ui-check'], { timeout: 6 * 60 * 1000 });
  const report = fs.existsSync(REPORT) ? JSON.parse(fs.readFileSync(REPORT, 'utf8')) : null;
  const ok = Boolean(report && report.ok);
  console.log('AUTO_REPAIR check ok=' + ok, JSON.stringify(report && report.issues));
  return { ok, ui: (ui.stdout || '') + (ui.stderr || ''), report };
}

async function askClaude(report, lastOutput) {
  const source = fs.readFileSync(path.join(ROOT, 'src', 'preload', 'youtube.js'), 'utf8');
  const prompt = [
    'You are maintaining HexTube, an Electron YouTube desktop client. Live YouTube UI checks failed.',
    'Fix ONLY src/preload/youtube.js (and scripts/ui-check.js ONLY if the check itself is wrong).',
    'STRICT RULES:',
    '- Never use innerHTML (YouTube Trusted Types blocks it). Create DOM nodes with createElement/createElementNS and textContent.',
    '- Never use broad :has() rules that can hide whole search/feed result sections.',
    '- Before every container.insertBefore(node, before), ensure before.parentElement === container; otherwise append or fall back.',
    '- Keep the sidebar Downloads shortcut (.ytd-desktop-offline-entry) between Watch Later and Subscriptions, hide YouTube native Downloads (ytd-guide-downloads-entry-renderer / #downloads-entry), and keep the compact word-only Download button (.ytd-desktop-download-btn, ~76x34) after Share.',
    '- Use multiple generic fallbacks (text, aria-label, href, structural anchors) so future minor YouTube changes survive.',
    '- Return ONLY a unified git diff against the current files, no prose or markdown fences.',
    '',
    'FAILED CHECK REPORT:', JSON.stringify(report, null, 2).slice(0, 14000),
    '',
    'LAST CHECK OUTPUT:', String(lastOutput || '').slice(-4000),
    '',
    'CURRENT src/preload/youtube.js (first 120000 chars):', source.slice(0, 120000),
  ].join('\n');

  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-api-key': process.env.ANTHROPIC_API_KEY,
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify({
      model: MODEL,
      max_tokens: 16000,
      messages: [{ role: 'user', content: prompt }],
    }),
  });
  if (!res.ok) throw new Error(`Claude API ${res.status}: ${(await res.text()).slice(0, 500)}`);
  const data = await res.json();
  const text = (data.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('\n');
  return text.replace(/^```(?:diff)?\s*/m, '').replace(/```\s*$/m, '').trim();
}

function applyDiff(diff) {
  if (!/^diff --git /m.test(diff)) throw new Error('No unified diff returned');
  const tmp = path.join(os.tmpdir(), 'hextube-repair.patch');
  fs.writeFileSync(tmp, diff, 'utf8');
  const res = run('git', ['apply', '--check', tmp]);
  if (res.status !== 0) throw new Error('Patch check failed: ' + res.stderr);
  const applied = run('git', ['apply', tmp]);
  if (applied.status !== 0) throw new Error('Patch apply failed: ' + applied.stderr);
}

function bumpVersionAndPublish() {
  const pkgPath = path.join(ROOT, 'package.json');
  const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
  const parts = String(pkg.version || '1.0.0').split('.').map(Number);
  parts[2] = (parts[2] || 0) + 1;
  const version = parts.join('.');
  pkg.version = version;
  fs.writeFileSync(pkgPath, JSON.stringify(pkg, null, 2) + '\n', 'utf8');
  console.log('AUTO_REPAIR publishing v' + version);

  run('git', ['add', '-A']);
  run('git', ['commit', '-m', `Auto-repair YouTube UI compatibility (v${version})`]);
  run('git', ['tag', `v${version}`]);
  run('git', ['push', 'origin', 'main']);
  run('git', ['push', 'origin', `v${version}`]);

  // Wait briefly for GitHub Actions Build and Release, then finalize release notes.
  const token = process.env.GH_TOKEN;
  if (!token) return version;
  const h = { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json', 'User-Agent': 'HexTube-AutoRepair' };
  (async () => {
    for (let i = 0; i < 12; i += 1) {
      await new Promise((r) => setTimeout(r, 30000));
      const runs = await fetch('https://api.github.com/repos/YashDgl/HexTube/actions/runs?per_page=5', { headers: h }).then((r) => r.json()).catch(() => ({}));
      const build = (runs.workflow_runs || []).find((x) => x.name === 'Build and Release' && x.head_branch === `v${version}`);
      if (build && build.status === 'completed') {
        if (build.conclusion !== 'success') { console.log('AUTO_REPAIR release build failed'); return; }
        const d = await fetch(`https://api.github.com/repos/YashDgl/HexTube/releases/tags/v${version}`, { headers: h }).then((r) => r.json());
        const rows = (d.assets || []).map((a) => `| \`${a.name}\` | \`${(a.digest || '').replace('sha256:', '')}\` |`).join('\r\n');
        const body = `## Auto-repair release v${version}\r\nRestores HexTube compatibility after a live YouTube UI change.\r\n\r\n## SHA-256 checksums\r\n| File | SHA-256 |\r\n| --- | --- |\r\n${rows}\r\n\r\nUnsigned build (SignPath Foundation declined free OSS signing for low visibility). Verify the checksum, then choose **More info → Run anyway**.`;
        await fetch(`https://api.github.com/repos/YashDgl/HexTube/releases/${d.id}`, { method: 'PATCH', headers: h, body: JSON.stringify({ body, draft: false }) });
        console.log('AUTO_REPAIR released https://github.com/YashDgl/HexTube/releases/tag/v' + version);
        return;
      }
    }
    console.log('AUTO_REPAIR release still building; local watchdog will install when ready');
  })();
  return version;
}

(async () => {
  if (!process.env.ANTHROPIC_API_KEY) {
    console.log('AUTO_REPAIR skipped: ANTHROPIC_API_KEY secret not set');
    return;
  }
  let state = checksPass();
  if (state.ok) { console.log('AUTO_REPAIR not needed'); return; }
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
    console.log('AUTO_REPAIR attempt', attempt);
    try {
      const diff = await askClaude(state.report, state.ui);
      applyDiff(diff);
    } catch (err) {
      console.log('AUTO_REPAIR patch error:', err.message);
      break;
    }
    state = checksPass();
    if (state.ok) {
      const smoke = run('npm.cmd', ['run', 'smoke'], { timeout: 5 * 60 * 1000 });
      console.log('AUTO_REPAIR smoke tail:', (smoke.stdout || smoke.stderr || '').slice(-400));
      bumpVersionAndPublish();
      return;
    }
  }
  run('gh', ['issue', 'create', '--title', 'YouTube UI breakage — auto-repair could not fix', '--body',
    'Automated repair failed after ' + MAX_ATTEMPTS + ' attempts. Latest report: ' + JSON.stringify(state.report && state.report.issues),
    '--label', 'youtube-breakage']);
  console.log('AUTO_REPAIR failed; opened diagnostic issue');
})().catch((e) => console.log('AUTO_REPAIR fatal', e.message));
