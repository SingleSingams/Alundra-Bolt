// Builds the hero's directional sword attacks (public/assets/knight-attacks.webp)
// from three AI-generated slash videos (white background, static camera):
// profile (strike to the right), front (towards the viewer), back (away).
//
// Unlike walk cycles, a strike is not a loop: the frames are picked by hand
// (wind-up -> strike -> follow-through, sword in frame) and listed below.
// Each row uses one pixel scale (the ready-stance figure height = HERO_HEIGHT,
// same as the walk sheet) and one feet anchor (the first picked frame), so a
// lunge in the video stays a lunge in the game and nothing jitters.
//
// Frames 512x384 (room for the raised/extended sword), feet centred at
// x=256, y=336 — 336/384 = 0.875, the same normalised origin as the walk and
// pose sheets, so the player sprite needs no origin change between anims.
//
// Usage: node scripts/build-attack-sheet.mjs <dir with profile/front/back.mp4> [workdir]
import sharp from 'sharp';
import path from 'path';
import { extract, cutout, footX } from './lib/video-frames.mjs';

const DIR = process.argv[2];
const WORK = process.argv[3] ?? path.join(DIR, 'work');
if (!DIR) throw new Error('usage: build-attack-sheet.mjs <dir> [workdir]');
const FW = 512, FH = 384, BASELINE_Y = 336, HERO_HEIGHT = 214;

// Video frame indices (ffmpeg `n`, 0-based = index into the extracted PNGs).
const ROWS = [
  { name: 'profile', frames: [75, 77, 78, 79, 80, 81, 83] },
  { name: 'front', frames: [60, 63, 64, 65, 66, 68, 70] },
  { name: 'back', frames: [58, 60, 62, 63, 64, 66, 68] },
];
const COLS = Math.max(...ROWS.map(r => r.frames.length));

const sheet = [];
for (const [row, spec] of ROWS.entries()) {
  const files = extract(DIR, WORK, spec.name);
  // the ready stance at the start of the clip defines the figure's size
  const ready = await cutout(files[0]);
  const scale = HERO_HEIGHT / (ready.box.y1 - ready.box.y0 + 1);
  const picked = [];
  for (const n of spec.frames) picked.push(await cutout(files[n]));
  const anchorX = footX(picked[0]);
  const anchorY = Math.max(...picked.map(f => f.box.y1));
  for (const [col, f] of picked.entries()) {
    const { x0, y0, x1, y1 } = f.box;
    const w = x1 - x0 + 1, h = y1 - y0 + 1;
    const pw = Math.round(w * scale), ph = Math.round(h * scale);
    const buf = await sharp(f.data, { raw: { width: f.W, height: f.H, channels: 4 } })
      .extract({ left: x0, top: y0, width: w, height: h })
      .resize(pw, ph, { kernel: 'lanczos3' }).png().toBuffer();
    let left = Math.round(FW / 2 + (x0 - anchorX) * scale);
    let top = Math.round(BASELINE_Y + (y1 - anchorY) * scale - ph);
    if (left < 0 || left + pw > FW || top < 0) console.warn(`  ${spec.name} col ${col} clipped (left=${left} w=${pw} top=${top})`);
    left = Math.max(0, Math.min(FW - pw, left));
    top = Math.max(0, Math.min(FH - ph, top));
    sheet.push({ input: buf, left: col * FW + left, top: row * FH + top });
  }
  console.log(spec.name, 'frames', spec.frames.join(','), 'scale', scale.toFixed(3));
}

await sharp({ create: { width: FW * COLS, height: FH * ROWS.length, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
  .composite(sheet).webp({ quality: 85, alphaQuality: 90 }).toFile('public/assets/knight-attacks.webp');
console.log('wrote public/assets/knight-attacks.webp');
