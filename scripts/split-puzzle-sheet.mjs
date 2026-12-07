// Usage: node scripts/split-puzzle-sheet.mjs <sheet.png> <out-dir>
// split the 4x2 puzzle prop sheet, remove the flat pale background per cell
import sharp from 'sharp';
const [src, outDir] = process.argv.slice(2);
const NAMES = [['pz-lever', 'pz-plate', 'pz-crystal', 'pz-block'], ['pz-key', 'pz-spikes', 'pz-tablet', 'pz-door']];
const EDGE = { 'pz-door': 224, 'pz-crystal': 200, 'pz-tablet': 200 };
const { data, info } = await sharp(src).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
const W = info.width, H = info.height, CW = W / 4, CH = H / 2;
for (let r = 0; r < 2; r++) for (let c = 0; c < 4; c++) {
  const x0 = Math.round(c * CW), y0 = Math.round(r * CH), w = Math.round(CW), h = Math.round(CH);
  const cell = Buffer.alloc(w * h * 4);
  for (let y = 0; y < h; y++) data.copy(cell, y * w * 4, ((y0 + y) * W + x0) * 4, ((y0 + y) * W + x0 + w) * 4);
  // background colour = median of the cell border
  const bs = [];
  for (let x = 0; x < w; x += 7) { bs.push(x * 4, ((h - 1) * w + x) * 4); }
  const med = (k) => { const v = bs.map(i => cell[i + k]).sort((a, b) => a - b); return v[v.length >> 1]; };
  const bg = [med(0), med(1), med(2)];
  const dist = (i) => Math.max(Math.abs(cell[i * 4] - bg[0]), Math.abs(cell[i * 4 + 1] - bg[1]), Math.abs(cell[i * 4 + 2] - bg[2]));
  const name = NAMES[r][c];
  const T = 16, F = name === 'pz-crystal' ? 80 : 46, PROP = name === 'pz-crystal' ? 60 : T;
  const isBg = new Uint8Array(w * h), q = new Int32Array(w * h); let qh = 0, qt = 0;
  const push = (i) => { if (!isBg[i] && dist(i) <= F) { isBg[i] = dist(i) <= T ? 1 : 2; if (dist(i) <= PROP) q[qt++] = i; } };
  for (let x = 0; x < w; x++) { push(x); push((h - 1) * w + x); }
  for (let y = 0; y < h; y++) { push(y * w); push(y * w + w - 1); }
  while (qh < qt) {
    const i = q[qh++], x = i % w, y = (i / w) | 0;
    if (x > 0) push(i - 1); if (x < w - 1) push(i + 1); if (y > 0) push(i - w); if (y < h - 1) push(i + w);
  }
  // the key's bow has closed loops: background seen through them isn't border-connected
  if (name === 'pz-key') for (let i = 0; i < w * h; i++) if (!isBg[i] && dist(i) <= 22) isBg[i] = 1;
  for (let i = 0; i < w * h; i++) {
    if (isBg[i] === 1) cell[i * 4 + 3] = 0;
    else if (isBg[i] === 2) cell[i * 4 + 3] = Math.round(255 * (dist(i) - T) / (F - T));
  }
  // clear a frame (sheet borders leave lines) and drop specks: keep components >= 3% of the largest
  const FR = 14;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (x < FR || y < FR || x >= w - FR || y >= h - FR) cell[(y * w + x) * 4 + 3] = 0;
  const lab = new Int32Array(w * h).fill(-1); const sizes = [];
  for (let s0 = 0; s0 < w * h; s0++) {
    if (lab[s0] >= 0 || cell[s0 * 4 + 3] < 24) continue;
    const id = sizes.length; let n = 0; const st = [s0]; lab[s0] = id;
    while (st.length) { const i = st.pop(); n++; const x = i % w, y = (i / w) | 0;
      for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, y > 0 ? i - w : -1, y < h - 1 ? i + w : -1])
        if (j >= 0 && lab[j] < 0 && cell[j * 4 + 3] >= 24) { lab[j] = id; st.push(j); } }
    sizes.push(n);
  }
  const big = Math.max(...sizes);
  for (let i = 0; i < w * h; i++) { const l = lab[i]; if (l < 0 ? cell[i * 4 + 3] > 0 && !nearKept(i) : sizes[l] < big * 0.03) cell[i * 4 + 3] = 0; }
  function nearKept(i) { const x = i % w, y = (i / w) | 0; for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) { const xx = x + dx, yy = y + dy; if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue; const l = lab[yy * w + xx]; if (l >= 0 && sizes[l] >= big * 0.03) return true; } return false; }
  const trimmed = await sharp(cell, { raw: { width: w, height: h, channels: 4 } }).png().toBuffer()
    .then(b => sharp(b).trim({ threshold: 1 }).toBuffer());
  const e = EDGE[name] ?? 160;
  const out = await sharp(trimmed).resize(e, e, { fit: 'inside' }).webp({ quality: 84, alphaQuality: 90 }).toFile(`${outDir}/${name}.webp`);
  console.log(name, out.width, out.height, out.size, 'bg', bg.join(','));
}
