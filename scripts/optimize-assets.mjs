/**
 * One-time asset optimization. Run with: node scripts/optimize-assets.mjs
 *
 * - Character spritesheets (1024² PNG, 4×4 grid of 256px frames):
 *   each frame is trimmed to its alpha bounding box and re-anchored
 *   bottom-center on a fresh 256² canvas (baseline y=224), then the sheet
 *   is reassembled as WebP. This fixes the off-center frames that made
 *   animations jump, enabling real walk/attack cycles.
 * - Buildings/decor: longest edge capped at 512px, WebP.
 * - Portraits: 320px, WebP. Unused portraits are deleted.
 *
 * Originals are deleted afterwards (they remain in git history).
 */
import sharp from 'sharp';
import { readdir, unlink, stat } from 'node:fs/promises';
import path from 'node:path';

const ASSETS = 'public/assets';
const FRAME = 256;
const GRID = 4;
/** Fixed foot line: content bottom sits here on every re-anchored frame. */
const BASELINE_Y = 224;

const CHARACTER_SHEETS = [
  'knight', 'npc-elder',
  'npc-woman-adventurer', 'npc-elder-woman', 'npc-old-explorer',
  'npc-old-pilgrim', 'npc-young-man', 'npc-innkeeper-woman',
  'enemy-goblin', 'enemy-orc', 'enemy-rat', 'enemy-dark-dragon', 'enemy-red-dragon',
];

const USED_PORTRAITS = [
  'boy-npc', 'elder-woman', 'explorer', 'girl-npc',
  'innkeeper', 'peasant-girl', 'void-tyrant', 'youngster',
];

/** Alpha bounding box of raw RGBA data; null if fully transparent. */
function alphaBBox(data, width, height, threshold = 8) {
  let minX = width, minY = height, maxX = -1, maxY = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const a = data[(y * width + x) * 4 + 3];
      if (a > threshold) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX < 0) return null;
  return { x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1 };
}

async function recenterSheet(file) {
  const img = sharp(file).ensureAlpha();
  const meta = await img.metadata();
  if (meta.width !== FRAME * GRID || meta.height !== FRAME * GRID) {
    console.warn(`  SKIP recenter (unexpected size ${meta.width}x${meta.height}): ${file}`);
    return null;
  }
  const raw = await img.raw().toBuffer();
  const sheetW = FRAME * GRID;

  const composites = [];
  for (let gy = 0; gy < GRID; gy++) {
    for (let gx = 0; gx < GRID; gx++) {
      // Extract one frame from the raw sheet buffer
      const frame = Buffer.alloc(FRAME * FRAME * 4);
      for (let y = 0; y < FRAME; y++) {
        const srcStart = ((gy * FRAME + y) * sheetW + gx * FRAME) * 4;
        raw.copy(frame, y * FRAME * 4, srcStart, srcStart + FRAME * 4);
      }
      const bbox = alphaBBox(frame, FRAME, FRAME);
      if (!bbox) continue; // empty cell stays empty

      const content = await sharp(frame, { raw: { width: FRAME, height: FRAME, channels: 4 } })
        .extract({ left: bbox.x, top: bbox.y, width: bbox.w, height: bbox.h })
        .png()
        .toBuffer();

      // Bottom-center anchor: same foot line for every frame.
      const left = gx * FRAME + Math.round((FRAME - bbox.w) / 2);
      const top = gy * FRAME + Math.max(0, Math.min(FRAME - bbox.h, BASELINE_Y - bbox.h));
      composites.push({ input: content, left, top });
    }
  }

  return sharp({
    create: { width: sheetW, height: sheetW, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } },
  })
    .composite(composites)
    .webp({ quality: 82, alphaQuality: 90 })
    .toBuffer();
}

async function sizeOf(file) {
  try { return (await stat(file)).size; } catch { return 0; }
}

async function run() {
  let before = 0, after = 0;

  // 1) Character sheets: trim + re-anchor + WebP
  for (const name of CHARACTER_SHEETS) {
    const src = path.join(ASSETS, `${name}.png`);
    const out = path.join(ASSETS, `${name}.webp`);
    before += await sizeOf(src);
    const buf = await recenterSheet(src);
    if (!buf) continue;
    await sharp(buf).toFile(out);
    after += await sizeOf(out);
    await unlink(src);
    console.log(`sheet    ${name}: → ${(buf.length / 1024).toFixed(0)} KB`);
  }

  // 2) Buildings + decor: downscale + WebP
  const entries = await readdir(ASSETS);
  for (const entry of entries) {
    if (!entry.endsWith('.png')) continue;
    const src = path.join(ASSETS, entry);
    const out = src.replace(/\.png$/, '.webp');
    before += await sizeOf(src);
    await sharp(src)
      .resize({ width: 512, height: 512, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 82, alphaQuality: 90 })
      .toFile(out);
    after += await sizeOf(out);
    await unlink(src);
    console.log(`image    ${entry} → webp`);
  }

  // 3) Portraits: used ones → 320px WebP; unused ones → delete
  const portraitDir = path.join(ASSETS, 'portraits');
  for (const entry of await readdir(portraitDir)) {
    if (!entry.endsWith('.png')) continue;
    const name = entry.replace(/\.png$/, '');
    const src = path.join(portraitDir, entry);
    before += await sizeOf(src);
    if (USED_PORTRAITS.includes(name)) {
      const out = path.join(portraitDir, `${name}.webp`);
      await sharp(src)
        .resize({ width: 320, height: 320, fit: 'inside', withoutEnlargement: true })
        .webp({ quality: 80 })
        .toFile(out);
      after += await sizeOf(out);
      console.log(`portrait ${name} → webp`);
    } else {
      console.log(`DELETE unused portrait ${name}`);
    }
    await unlink(src);
  }

  console.log(`\nTotal: ${(before / 1048576).toFixed(1)} MB → ${(after / 1048576).toFixed(1)} MB`);
}

run().catch((err) => { console.error(err); process.exit(1); });
