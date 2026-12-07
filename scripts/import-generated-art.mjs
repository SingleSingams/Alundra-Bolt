// Imports AI-generated painterly art into the game's asset formats.
//
// Input: a directory of downloaded PNGs named <key>.png (transparent sprites,
// opaque ground/title art). Output, written into public/assets/:
//   characters  -> one 256px frame, the pose bottom-centred at BASELINE_Y
//                  (motion is procedural in code: bob/lean/squash); loaded as
//                  a 256px spritesheet, so frame 0 / the single-frame anims work
//   portraits   -> head-and-shoulders crop of the NPC sprite (320px wide)
//   buildings / decor -> trimmed, fitted to the old asset's box (keeps the
//                  layout scales in WorldBuilder valid)
//   ground-*    -> 512² seamless texture
//   title-art   -> 1600px-wide backdrop
//
// Usage: node scripts/import-generated-art.mjs <dir-with-pngs>
import sharp from 'sharp';
import { existsSync, readdirSync } from 'fs';
import path from 'path';

const SRC = process.argv[2];
if (!SRC) throw new Error('usage: import-generated-art.mjs <dir>');
const OUT = 'public/assets';
const FRAME = 256;
const BASELINE_Y = 224;
const CHAR_BOX_W = 236;
const CHAR_BOX_H = 216;

const files = readdirSync(SRC).filter(f => f.endsWith('.png'));

async function trimmed(file) {
  // trim() on transparent edges; threshold keeps soft anti-aliased edges
  return sharp(file).ensureAlpha().trim({ threshold: 6 }).png().toBuffer({ resolveWithObject: true });
}

async function characterSheet(key, file) {
  const { data, info } = await trimmed(file);
  const scale = Math.min(CHAR_BOX_W / info.width, CHAR_BOX_H / info.height);
  const w = Math.max(1, Math.round(info.width * scale));
  const h = Math.max(1, Math.round(info.height * scale));
  const frame = await sharp(data).resize(w, h, { kernel: 'lanczos3' }).png().toBuffer();
  const left = Math.round((FRAME - w) / 2);
  const top = BASELINE_Y - h;
  // One 256px frame: every pose is procedural motion on this single image.
  // (Was a 4x4 sheet of 16 identical frames — 16x the download and 4 MB of
  // GPU memory per character for nothing.)
  await sharp({ create: { width: FRAME, height: FRAME, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
    .composite([{ input: frame, left, top }]).webp({ quality: 86, alphaQuality: 90 }).toFile(path.join(OUT, `${key}.webp`));
  return { data, info };
}

async function portraitFrom(key, trimmedImg) {
  const { data, info } = trimmedImg;
  // head + shoulders: the top ~40% of the figure, horizontally centred on the
  // upper body (widest painted columns in that band)
  const cropH = Math.round(info.height * 0.4);
  const cropW = Math.min(info.width, Math.round(cropH * 1.33));
  const left = Math.max(0, Math.round((info.width - cropW) / 2));
  await sharp(data)
    .extract({ left, top: 0, width: cropW, height: cropH })
    .resize(320, 240, { fit: 'cover', position: 'top' })
    .flatten({ background: { r: 41, g: 37, b: 36 } })
    .webp({ quality: 86 })
    .toFile(path.join(OUT, 'portraits', `${key.replace(/^npc-/, '')}.webp`));
}

// Longest-edge texture size for world-dressing props (~3.5x their in-game
// display size so they stay crisp at max camera zoom on high-DPI phones).
const DECOR_MAX_EDGE = {
  'decor-grass-tuft': 140, 'decor-tall-grass': 220, 'decor-flowers-blue': 150,
  'decor-mushrooms': 140, 'decor-fern': 180, 'decor-fence': 240, 'decor-well': 240,
  'decor-haybales': 220, 'decor-cart': 280, 'decor-lantern': 200, 'decor-crates': 220,
  'decor-ruin-pillar': 240, 'decor-statue': 260, 'decor-gravestone': 140,
  'decor-crystals': 180, 'decor-brazier': 160, 'decor-bones': 160, 'decor-rubble': 240,
  'decor-void-crystal': 220, 'decor-signpost': 180,
  // village animals (Critter.ts; procedural hop/peck/graze motion)
  'animal-hen': 140, 'animal-cat': 140, 'animal-dog': 170, 'animal-sheep': 180,
  // forest camp (Schritt 2)
  'decor-tent': 260, 'decor-hunting-stand': 220, 'decor-fairy-ring': 300, 'decor-forest-shrine': 180,
  // Silberufer (Schritt 3)
  'decor-lake': 1400, 'decor-pier': 320, 'decor-reeds': 200, 'animal-duck': 140,
  'quest-toy-sword': 120, 'quest-ribbon': 110, 'quest-music-box': 110,
};

async function fittedImage(key, file) {
  const old = path.join(OUT, `${key}.webp`);
  let boxW = DECOR_MAX_EDGE[key] ?? 400, boxH = boxW;
  if (!DECOR_MAX_EDGE[key] && existsSync(old)) {
    const m = await sharp(old).metadata();
    boxW = m.width; boxH = m.height;
  }
  const { data } = await trimmed(file);
  await sharp(data)
    .resize(boxW, boxH, { fit: 'inside', kernel: 'lanczos3' })
    .webp({ quality: 86, alphaQuality: 90 })
    .toFile(path.join(OUT, `${key}.webp.tmp`));
  const { renameSync } = await import('fs');
  renameSync(path.join(OUT, `${key}.webp.tmp`), old);
}

/**
 * Makes a texture tile seamlessly: blend the image with a half-offset (rolled)
 * copy. The rolled copy is seamless at the tile border (its border is the
 * original's continuous interior); the original covers the rolled copy's
 * seam cross in the middle. Radial mask between them.
 */
async function seamlessSquare(file, size) {
  const m = await sharp(file).metadata();
  const side = Math.min(m.width, m.height);
  const { data } = await sharp(file)
    .extract({ left: Math.round((m.width - side) / 2), top: Math.round((m.height - side) / 2), width: side, height: side })
    .resize(size, size)
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const out = Buffer.alloc(size * size * 3);
  const half = size / 2;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const rx = (x + half) % size, ry = (y + half) % size;
    // weight of the ORIGINAL: 1 in the centre, 0 at the borders
    const dx = Math.abs(x - half) / half, dy = Math.abs(y - half) / half;
    const d = Math.max(dx, dy);
    const w = Math.min(1, Math.max(0, (0.92 - d) / 0.45));
    const o = (y * size + x) * 3, r = (ry * size + rx) * 3;
    for (let c = 0; c < 3; c++) out[o + c] = Math.round(data[o + c] * w + data[r + c] * (1 - w));
  }
  return sharp(out, { raw: { width: size, height: size, channels: 3 } });
}

for (const f of files) {
  const key = f.replace(/\.png$/, '');
  const file = path.join(SRC, f);
  if (key === 'hero') {
    await characterSheet('knight', file);
  } else if (key === 'boss') {
    const t = await characterSheet('boss-tyrant', file);
    await portraitFrom('void-tyrant', t);
  } else if (key.startsWith('enemy-')) {
    await characterSheet(key, file);
  } else if (key.startsWith('npc-')) {
    const t = await characterSheet(key, file);
    await portraitFrom(key, t);
  } else if (key.startsWith('building-') || key.startsWith('decor-') || key.startsWith('animal-') || key.startsWith('quest-')) {
    await fittedImage(key, file);
  } else if (key.startsWith('ground-')) {
    await (await seamlessSquare(file, 512)).webp({ quality: 85 }).toFile(path.join(OUT, `${key}.webp`));
  } else if (key === 'title-art') {
    await sharp(file).resize(1600, null).webp({ quality: 82 }).toFile(path.join(OUT, 'title-art.webp'));
  } else {
    console.warn('skipped', key);
    continue;
  }
  console.log('imported', key);
}
