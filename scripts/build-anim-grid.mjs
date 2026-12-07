// Builds a 2x2 start frame (1080x1080, pure white) from generated enemy art:
// four creatures per AI video (one per quadrant) — scripts/build-enemy-anims.mjs
// cuts the quadrants apart again. '-' leaves a quadrant empty.
// Usage: node scripts/build-anim-grid.mjs <out.png> <img|-> <img|-> <img|-> <img|->
//        node scripts/build-anim-grid.mjs <out.png> <img>   (single creature, 1080x1080)
import sharp from 'sharp';
const [out, ...files] = process.argv.slice(2);
// one image: a single creature, large and centred (better motion than a grid)
const SINGLE = files.length === 1;
const CELL = SINGLE ? 1080 : 540, BOX = SINGLE ? 760 : 400, FOOT = CELL - (SINGLE ? 150 : 70);
async function cut(file) {
  const { data, info } = await sharp(file).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const W = info.width, H = info.height;
  const bg = new Uint8Array(W * H), q = new Int32Array(W * H); let qh = 0, qt = 0;
  const minC = i => Math.min(data[i * 4], data[i * 4 + 1], data[i * 4 + 2]);
  const isBg = i => data[i * 4 + 3] < 20 || minC(i) >= 232;
  const push = i => { if (!bg[i] && isBg(i)) { bg[i] = 1; q[qt++] = i; } };
  for (let x = 0; x < W; x++) { push(x); push((H - 1) * W + x); }
  for (let y = 0; y < H; y++) { push(y * W); push(y * W + W - 1); }
  while (qh < qt) { const i = q[qh++], x = i % W, y = (i / W) | 0; if (x > 0) push(i - 1); if (x < W - 1) push(i + 1); if (y > 0) push(i - W); if (y < H - 1) push(i + W); }
  for (let i = 0; i < W * H; i++) if (bg[i]) data[i * 4 + 3] = 0;
  return sharp(await sharp(data, { raw: { width: W, height: H, channels: 4 } }).png().toBuffer()).trim({ threshold: 1 }).png().toBuffer();
}
const comps = [];
for (const [i, f] of files.entries()) {
  if (f === '-') continue;
  const img = await sharp(await cut(f)).resize(BOX, BOX, { fit: 'inside' }).png().toBuffer();
  const m = await sharp(img).metadata();
  const cx = SINGLE ? CELL / 2 : (i % 2) * CELL + CELL / 2, cy = SINGLE ? 0 : Math.floor(i / 2) * CELL;
  comps.push({ input: img, left: Math.round(cx - m.width / 2), top: Math.round(cy + FOOT - m.height) });
}
const SIZE = SINGLE ? CELL : 2 * CELL;
await sharp({ create: { width: SIZE, height: SIZE, channels: 3, background: '#ffffff' } }).composite(comps).png().toFile(out);
console.log('wrote', out);
