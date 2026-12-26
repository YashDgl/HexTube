'use strict';

// Composites the real HexTube toolbar onto the YouTube/web captures and then
// builds the animated tour video (docs/hextube-tour.mp4).
// Run: node scripts/promo-finish.js
const { spawnSync } = require('node:child_process');
const path = require('node:path');
const fs = require('node:fs');

const PROJECT = path.join(__dirname, '..');
const FFMPEG = path.join(PROJECT, 'bin', 'ffmpeg.exe');
const SHOTS = path.join(PROJECT, 'docs', 'screenshots');

function compositeToolbar(name) {
  const img = path.join(SHOTS, name).replace(/\\/g, '/');
  const bar = path.join(SHOTS, '00-toolbar.png').replace(/\\/g, '/');
  const tmp = path.join(SHOTS, 'tmp-' + name);
  const res = spawnSync(FFMPEG, ['-hide_banner', '-loglevel', 'error', '-y',
    '-i', img, '-i', bar,
    '-filter_complex', '[0:v]pad=iw:ih+48:0:48:color=0x0f0f0f[p];[1:v]crop=iw:48:0:0[bar];[p][bar]overlay=0:0:shortest=1[v]',
    '-map', '[v]', tmp], { windowsHide: true });
  if (res.status !== 0) throw new Error(`Toolbar composite failed for ${name}: ${(res.stderr || '').toString()}`);
  fs.renameSync(tmp, path.join(SHOTS, name));
  console.log('TOOLBAR_APPLIED ' + name);
}

for (const name of ['01-home.png', '02-watch.png', '03-search.png']) compositeToolbar(name);
require('./promo-video').buildVideo();
