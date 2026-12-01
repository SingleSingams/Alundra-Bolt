// Builds the hero sheet (public/assets/knight.webp) from separately painted
// poses. Frames are 512x256 (2x2 grid -> 1024x512) so the sword of the attack
// pose fits. Every pose is anchored at its FEET (mean x of the bottom rows,
// bottom edge at BASELINE_Y) — not at its bounding-box centre — so switching
// poses never makes the knight jump sideways.
//
// Frame order: 0 idle, 1 walk-a, 2 walk-b, 3 attack
// Usage: node scripts/build-hero-sheet.mjs <dir with hero-idle/-walk-a/-walk-b/-attack.png>
import sharp from 'sharp';
import path from 'path';

const DIR = process.argv[2];
if (!DIR) throw new Error('usage: build-hero-sheet.mjs <dir>');
const FW = 512, FH = 256, BASELINE_Y = 224;
const IDLE_HEIGHT = 216;
const POSES = [
  { file: 'hero-idle.png' },
  { file: 'hero-walk-a.png' },
  { file: 'hero-walk-b.png' },
  { file: 'hero-attack.png' },
];

async function load(file) {
  const { data, info } = await sharp(path.join(DIR, file)).ensureAlpha().trim({ threshold: 6 })
    .raw().toBuffer({ resolveWithObject: true });
  // feet anchor: mean x of opaque pixels in the bottom 8% of the figure
  const band = Math.max(4, Math.round(info.height * 0.08));
  let sx = 0, n = 0;
  for (let y = info.height - band; y < info.height; y++) for (let x = 0; x < info.width; x++) {
    if (data[(y * info.width + x) * 4 + 3] > 128) { sx += x; n++; }
  }
  return { data, info, footX: n ? sx / n : info.width / 2 };
}

const loaded = [];
for (const p of POSES) loaded.push(await load(p.file));

// One pixel scale for all poses, taken from the idle pose: the generator drew
// every pose at the same canvas scale, so equal scale keeps the knight's size
// constant across frames (a crouching lunge is SUPPOSED to be shorter).
const scale = IDLE_HEIGHT / loaded[0].info.height;
const composites = [];
for (const [i, l] of loaded.entries()) {
  let s = scale;
  const w = l.info.width * s;
  const h = l.info.height * s;
  // safety: never overflow the frame
  const fit = Math.min(1, (FW - 8) / w, (BASELINE_Y - 4) / h);
  s *= fit;
  const pw = Math.round(l.info.width * s), ph = Math.round(l.info.height * s);
  const buf = await sharp(l.data, { raw: { width: l.info.width, height: l.info.height, channels: 4 } })
    .resize(pw, ph, { kernel: 'lanczos3' }).png().toBuffer();
  let left = Math.round(FW / 2 - l.footX * s);
  left = Math.max(0, Math.min(FW - pw, left));
  const top = BASELINE_Y - ph;
  composites.push({ input: buf, left: (i % 2) * FW + left, top: Math.floor(i / 2) * FH + top });
  console.log(POSES[i].file, `${pw}x${ph}`, 'scale', s.toFixed(4), 'footX', Math.round(l.footX * s));
}

await sharp({ create: { width: FW * 2, height: FH * 2, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
  .composite(composites).webp({ quality: 88, alphaQuality: 92 }).toFile('public/assets/knight.webp');
console.log('wrote public/assets/knight.webp');
