// Removes a flat white background from generated sprites (when the image
// model ignored "transparent background"). Flood-fills from the image border
// over near-white pixels, so white areas INSIDE the subject (plaster walls,
// highlights) survive. Edge pixels get a soft alpha ramp instead of a hard cut.
//
// Usage: node scripts/remove-white-bg.mjs <file.png> [<file.png> ...]
import sharp from 'sharp';

const BG_MIN = 232;   // min(r,g,b) above this counts as background white
const EDGE_MIN = 205; // feather band for anti-aliased borders

for (const file of process.argv.slice(2)) {
  const { data, info } = await sharp(file).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const { width: W, height: H } = info;
  const isBg = new Uint8Array(W * H);
  const minC = (i) => Math.min(data[i * 4], data[i * 4 + 1], data[i * 4 + 2]);
  const queue = new Int32Array(W * H);
  let qh = 0, qt = 0;
  const push = (i) => { if (!isBg[i] && minC(i) >= BG_MIN) { isBg[i] = 1; queue[qt++] = i; } };
  for (let x = 0; x < W; x++) { push(x); push((H - 1) * W + x); }
  for (let y = 0; y < H; y++) { push(y * W); push(y * W + W - 1); }
  while (qh < qt) {
    const i = queue[qh++];
    const x = i % W, y = (i / W) | 0;
    if (x > 0) push(i - 1);
    if (x < W - 1) push(i + 1);
    if (y > 0) push(i - W);
    if (y < H - 1) push(i + W);
  }
  // Generators leave a few off-white compression artefacts in the outermost
  // pixels; subjects never touch the frame, so a thin border is always cleared.
  const FRAME_PX = 6;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (x < FRAME_PX || y < FRAME_PX || x >= W - FRAME_PX || y >= H - FRAME_PX) isBg[y * W + x] = 1;
  }
  let cleared = 0;
  for (let i = 0; i < W * H; i++) {
    if (isBg[i]) { data[i * 4 + 3] = 0; cleared++; continue; }
    // feather: subject pixels touching the background that are still whitish
    const x = i % W, y = (i / W) | 0;
    const touches = (x > 0 && isBg[i - 1]) || (x < W - 1 && isBg[i + 1]) ||
                    (y > 0 && isBg[i - W]) || (y < H - 1 && isBg[i + W]);
    if (!touches) continue;
    const m = minC(i);
    if (m >= EDGE_MIN) {
      data[i * 4 + 3] = Math.round(255 * (1 - (m - EDGE_MIN) / (255 - EDGE_MIN)));
    }
  }
  await sharp(data, { raw: { width: W, height: H, channels: 4 } }).png().toFile(file + '.tmp.png');
  const { renameSync } = await import('fs');
  renameSync(file + '.tmp.png', file);
  console.log(`${file}: cleared ${(cleared / (W * H) * 100).toFixed(0)}% background`);
}
