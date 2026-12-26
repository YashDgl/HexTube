'use strict';

// Generates synthetic, brand-colored demo media in %TEMP% for promo screenshots.
// No YouTube content, no personal data.
const { spawnSync } = require('node:child_process');
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');

const PROJECT = path.join(__dirname, '..');
const FFMPEG = path.join(PROJECT, 'bin', 'ffmpeg.exe');
const VIDEO = path.join(os.tmpdir(), 'hextube-promo-sample.mp4');
const THUMB = path.join(os.tmpdir(), 'hextube-promo-thumb.png');
const FONT = 'C\\:/Windows/Fonts/segoeuib.ttf';
const FONT_REG = 'C\\:/Windows/Fonts/segoeui.ttf';

function run(args) {
  const res = spawnSync(FFMPEG, ['-hide_banner', '-loglevel', 'error', '-y', ...args], { windowsHide: true });
  if (res.status !== 0) throw new Error('ffmpeg failed: ' + (res.stderr || '').toString().slice(0, 300));
}

run([
  '-f', 'lavfi', '-i', 'gradients=s=1280x720:r=30:d=20:c0=0x0f0f0f:c1=0x250914:c2=0xff0033:c3=0x0f0f0f:type=linear:speed=0.02',
  '-f', 'lavfi', '-i', 'sine=frequency=220:duration=20',
  '-vf',
  `drawtext=fontfile=${FONT}:text='HexTube':fontsize=96:fontcolor=white:x=(w-text_w)/2:y=250,` +
  `drawtext=fontfile=${FONT_REG}:text='Offline playback  |  1080p':fontsize=34:fontcolor=0xE0E0E0:x=(w-text_w)/2:y=380,` +
  `drawbox=x=(w-240)/2:y=470:w=240:h=5:color=0xFF0033:t=fill`,
  '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-preset', 'ultrafast', '-crf', '24',
  '-c:a', 'aac', '-shortest', VIDEO,
]);

run([
  '-f', 'lavfi', '-i', 'color=c=0x180a10:s=640x360:d=1',
  '-vf',
  `drawbox=x=0:y=0:w=640:h=360:color=0x220814@0.8:t=fill,` +
  `drawtext=fontfile=${FONT}:text='HexTube':fontsize=54:fontcolor=white:x=(w-text_w)/2:y=130,` +
  `drawbox=x=(w-140)/2:y=215:w=140:h=4:color=0xFF0033:t=fill`,
  '-frames:v', '1', THUMB,
]);

console.log('PROMO_ASSETS_DONE', VIDEO, THUMB, fs.statSync(VIDEO).size);
