'use strict';

// Builds docs/hextube-tour.mp4 from the sanitized screenshots in docs/screenshots.
// Uses only local FFmpeg (bin/ffmpeg.exe) — no uploads, no third-party data.
// Run: node scripts/promo-video.js
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');

const PROJECT = path.join(__dirname, '..');
const FFMPEG = path.join(PROJECT, 'bin', 'ffmpeg.exe');
const SHOTS = path.join(PROJECT, 'docs', 'screenshots');
const OUT = path.join(PROJECT, 'docs', 'hextube-tour.mp4');
const TMP = path.join(os.tmpdir(), 'hextube-promo-segments');
const FONT = 'C\\:/Windows/Fonts/segoeuib.ttf';
const FONT_REG = 'C\\:/Windows/Fonts/segoeui.ttf';

function esc(text) {
  return String(text)
    .replace(/\\/g, '\\\\')
    .replace(/:/g, '\\:')
    .replace(/'/g, "\\'")
    .replace(/%/g, '\\%')
    .replace(/,/g, '\\,');
}

const SCENES = [
  {
    kind: 'logo', duration: 5,
    title: 'HexTube', subtitle: 'YouTube, with the desktop features you actually want.',
    kicker: 'FREE · OPEN SOURCE · WINDOWS',
  },
  {
    image: '01-home.png', duration: 7,
    title: 'The real YouTube, in a native window',
    subtitle: 'Custom toolbar · Sidebar Downloads tab · Ad-free viewing',
  },
  {
    image: '02-watch.png', duration: 7,
    title: 'Everyday extras, built right in',
    subtitle: 'SponsorBlock · Return YouTube Dislike · Compact Download button',
  },
  {
    image: '03-search.png', duration: 6,
    title: 'Search & feed under your control',
    subtitle: 'Keyword, duration and view filters · DeArrow · Ghost mode',
  },
  {
    image: '04-settings.png', duration: 7,
    title: 'Every preference, saved locally',
    subtitle: 'Themes · Player · Privacy · Series tracker · Import / Export',
  },
  {
    image: '07-downloads.png', duration: 7,
    title: 'Downloads at any quality',
    subtitle: 'Best / 4K / 1440p / 1080p / 720p / 480p / Audio · Save to device',
  },
  {
    image: '05-offline-library.png', duration: 7,
    title: 'Private offline library',
    subtitle: 'Or save inside the app · Plays without internet · Real delete',
  },
  {
    image: '06-offline-player.png', duration: 7,
    title: 'YouTube-style offline player',
    subtitle: 'Auto-hiding controls · Speed · Loop · PiP · 300% volume boost',
  },
  {
    image: '08-mini-player.png', duration: 6,
    title: 'Desktop integration',
    subtitle: 'Mini player · Tray · Media keys · SHA-256 verified auto-updater',
  },
  {
    kind: 'logo', duration: 6, outro: true,
    title: 'HexTube', subtitle: 'github.com/YashDgl/HexTube',
    kicker: 'MIT LICENSE · DOWNLOAD FROM GITHUB RELEASES',
  },
];

function run(args) {
  const res = spawnSync(FFMPEG, ['-hide_banner', '-loglevel', 'error', '-y', ...args], {
    encoding: 'utf8', maxBuffer: 8 * 1024 * 1024, timeout: 10 * 60 * 1000,
  });
  if (res.status !== 0) throw new Error(`FFmpeg failed: ${res.stderr || res.stdout}`);
}

function chain(startPad, filters) {
  let pad = startPad;
  const parts = [];
  filters.forEach((f, i) => {
    const next = i === filters.length - 1 ? '[v]' : `[x${i}]`;
    parts.push(`${pad}${f}${next}`);
    pad = next;
  });
  return parts.join(';');
}

function buildScene(scene, index) {
  const dur = scene.duration;
  const out = path.join(TMP, `s${String(index).padStart(2, '0')}.mp4`);
  const fadeOutStart = (dur - 0.45).toFixed(2);

  if (scene.kind === 'logo') {
    const logo = path.join(PROJECT, 'docs', 'logo.png').replace(/\\/g, '/');
    const logoFilter = scene.outro
      ? `[1:v]scale=260:260,format=rgba,zoompan=z='min(1+0.0008*on,1.06)':d=1:s=260x260:fps=30[logo]`
      : `[1:v]scale=260:260,format=rgba,zoompan=z='min(1.14-0.0005*on,1.0)':d=1:s=260x260:fps=30[logo]`;
    const filter = [
      `[0:v]format=yuv420p,drawbox=x=0:y=0:w=iw:h=ih:color=0x0f0f0f:t=fill[bg]`,
      logoFilter,
      chain('[bg][logo]', [
        'overlay=(W-w)/2:270:shortest=1',
        `drawtext=fontfile=${FONT}:text='${esc(scene.title)}':fontsize=84:fontcolor=white:x=(w-text_w)/2:y=570:alpha='if(lt(t,0.5),t/0.5,1)'`,
        `drawtext=fontfile=${FONT_REG}:text='${esc(scene.subtitle)}':fontsize=34:fontcolor=0xBBBBBB:x=(w-text_w)/2:y=690:alpha='if(lt(t,0.8),max(0,(t-0.3)/0.5),1)'`,
        'drawbox=x=780:y=785:w=360:h=4:color=0xFF0033:t=fill',
        `drawtext=fontfile=${FONT}:text='${esc(scene.kicker)}':fontsize=22:fontcolor=0xFF3355:x=(w-text_w)/2:y=820:alpha='if(lt(t,1.0),max(0,(t-0.5)/0.5),1)'`,
        `fade=t=in:st=0:d=0.45,fade=t=out:st=${fadeOutStart}:d=0.45`,
      ]),
    ].join(';');
    run([
      '-f', 'lavfi', '-t', String(dur), '-r', '30', '-i', 'color=c=black:s=1920x1080',
      '-loop', '1', '-framerate', '30', '-i', logo,
      '-filter_complex', filter, '-map', '[v]', '-t', String(dur),
      '-c:v', 'libx264', '-preset', 'medium', '-crf', '22', '-pix_fmt', 'yuv420p', out,
    ]);
    return out;
  }

  const img = path.join(SHOTS, scene.image).replace(/\\/g, '/');
  const filter = chain('[0:v]', [
    'scale=1920:1080:force_original_aspect_ratio=increase,crop=1920:1080:0:0',
    "zoompan=z='min(1.0+0.00035*on,1.09)':d=1:s=1920x1080:fps=30:x='iw/2-(iw/zoom/2)':y='0'",
    'drawbox=x=0:y=845:w=1920:h=235:color=black@0.76:t=fill',
    'drawbox=x=80:y=845:w=7:h=235:color=0xFF0033:t=fill',
    `drawtext=fontfile=${FONT}:text='${esc(scene.title)}':fontsize=44:fontcolor=white:x=115:y=905:alpha='if(lt(t,0.45),t/0.45,1)'`,
    `drawtext=fontfile=${FONT_REG}:text='${esc(scene.subtitle)}':fontsize=27:fontcolor=0xD8D8D8:x=115:y=980:alpha='if(lt(t,0.75),max(0,(t-0.3)/0.45),1)'`,
    `fade=t=in:st=0:d=0.35,fade=t=out:st=${fadeOutStart}:d=0.45`,
  ]);
  run([
    '-loop', '1', '-framerate', '30', '-i', img,
    '-filter_complex', filter, '-map', '[v]', '-t', String(dur),
    '-c:v', 'libx264', '-preset', 'medium', '-crf', '22', '-pix_fmt', 'yuv420p', out,
  ]);
  return out;
}

function buildVideo() {
  fs.mkdirSync(TMP, { recursive: true });
  const files = SCENES.map((scene, i) => {
    const file = buildScene(scene, i);
    console.log('SCENE', i + 1, scene.title);
    return file;
  });
  const list = path.join(TMP, 'list.txt');
  fs.writeFileSync(list, files.map((f) => `file '${f.replace(/\\/g, '/')}'`).join('\r\n'), 'utf8');
  run(['-f', 'concat', '-safe', '0', '-i', list, '-c', 'copy', '-movflags', '+faststart', OUT]);
  console.log('VIDEO_DONE', OUT, fs.statSync(OUT).size);
}

module.exports = { buildVideo };
if (require.main === module) buildVideo();
