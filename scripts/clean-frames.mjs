// One-time frame cleaner for 4x4x256 character sheets.
//
// The source art overflows its 256px cells, so every frame contains slivers
// of the neighbouring frames at its edges ("double knight" while walking).
// Per frame: connected-component labeling on the alpha channel, keep the main
// character (largest component + anything near it), erase edge slivers, then
// re-anchor the cleaned character bottom-centre at BASELINE_Y.
//
// Usage: node scripts/clean-frames.mjs
import sharp from 'sharp';
import { readdirSync } from 'fs';

const FRAME = 256;
const GRID = 4;
const BASELINE_Y = 224; // feet line, matches optimize-assets.mjs
const NEAR_PX = 14;     // keep disconnected parts this close to the main body

const SHEETS = readdirSync('public/assets')
  .filter(f => /^(knight|enemy-|npc-)/.test(f) && f.endsWith('.webp'))
  .map(f => `public/assets/${f}`);

function labelComponents(alpha, w, h) {
  const labels = new Int32Array(w * h).fill(-1);
  const comps = [];
  const stack = [];
  for (let i = 0; i < w * h; i++) {
    if (alpha[i] < 16 || labels[i] !== -1) continue;
    const id = comps.length;
    const comp = { id, size: 0, minX: w, minY: h, maxX: 0, maxY: 0, px: [] };
    stack.push(i);
    labels[i] = id;
    while (stack.length) {
      const p = stack.pop();
      comp.size++;
      comp.px.push(p);
      const x = p % w, y = (p / w) | 0;
      if (x < comp.minX) comp.minX = x;
      if (x > comp.maxX) comp.maxX = x;
      if (y < comp.minY) comp.minY = y;
      if (y > comp.maxY) comp.maxY = y;
      // 8-connectivity so anti-aliased diagonals stay attached
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue;
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const n = ny * w + nx;
        if (alpha[n] >= 16 && labels[n] === -1) { labels[n] = id; stack.push(n); }
      }
    }
    comps.push(comp);
  }
  return comps;
}

function boxesNear(a, b, dist) {
  return a.minX <= b.maxX + dist && b.minX <= a.maxX + dist &&
         a.minY <= b.maxY + dist && b.minY <= a.maxY + dist;
}

async function cleanSheet(path) {
  const { data, info } = await sharp(path).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const W = info.width;
  const out = Buffer.alloc(W * W * 4, 0);
  let removedTotal = 0;

  for (let fy = 0; fy < GRID; fy++) for (let fx = 0; fx < GRID; fx++) {
    // pull the frame
    const alpha = new Uint8Array(FRAME * FRAME);
    for (let y = 0; y < FRAME; y++) for (let x = 0; x < FRAME; x++) {
      const src = ((fy * FRAME + y) * W + fx * FRAME + x) * 4;
      alpha[y * FRAME + x] = data[src + 3];
    }
    const comps = labelComponents(alpha, FRAME, FRAME);
    if (!comps.length) continue;

    // main = largest component
    const main = comps.reduce((a, b) => (b.size > a.size ? b : a));
    const keep = new Set([main.id]);
    const touchesEdge = (c) =>
      c.minX === 0 || c.maxX === FRAME - 1 || c.minY === 0 || c.maxY === FRAME - 1;
    // Keep detached pieces near the main body (held items, outlines) — but a
    // non-main component touching the cell border is neighbouring-frame bleed
    // ("double knight"), however close it sits.
    let grew = true;
    while (grew) {
      grew = false;
      for (const c of comps) {
        if (keep.has(c.id) || touchesEdge(c)) continue;
        for (const k of comps) {
          if (!keep.has(k.id)) continue;
          if (boxesNear(c, k, NEAR_PX)) { keep.add(c.id); grew = true; break; }
        }
      }
    }
    // Edge slivers: anything still unkept gets erased.
    const kept = comps.filter(c => keep.has(c.id));
    removedTotal += comps.length - kept.length;

    // bbox of kept pixels for re-anchoring
    let minX = FRAME, maxX = 0, minY = FRAME, maxY = 0;
    const keepMask = new Uint8Array(FRAME * FRAME);
    for (const c of kept) for (const p of c.px) {
      keepMask[p] = 1;
      const x = p % FRAME, y = (p / FRAME) | 0;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
    const bw = maxX - minX + 1;
    const bh = maxY - minY + 1;
    const dstX = Math.round((FRAME - bw) / 2);
    const dstY = Math.max(0, BASELINE_Y - bh);

    for (let y = minY; y <= maxY; y++) for (let x = minX; x <= maxX; x++) {
      if (!keepMask[y * FRAME + x]) continue;
      const nx = dstX + (x - minX);
      const ny = dstY + (y - minY);
      if (nx < 0 || ny < 0 || nx >= FRAME || ny >= FRAME) continue;
      const src = ((fy * FRAME + y) * W + fx * FRAME + x) * 4;
      const dst = ((fy * FRAME + ny) * W + fx * FRAME + nx) * 4;
      out[dst] = data[src];
      out[dst + 1] = data[src + 1];
      out[dst + 2] = data[src + 2];
      out[dst + 3] = data[src + 3];
    }
  }

  await sharp(out, { raw: { width: W, height: W, channels: 4 } })
    .webp({ quality: 82 })
    .toFile(path + '.tmp');
  const { renameSync } = await import('fs');
  renameSync(path + '.tmp', path);
  console.log(`${path}: removed ${removedTotal} sliver components`);
}

for (const sheet of SHEETS) await cleanSheet(sheet);
console.log('done');
