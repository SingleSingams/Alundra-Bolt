// Shared helpers for turning AI "white background" videos into sprite frames
// (used by build-walk-sheet.mjs and build-attack-sheet.mjs).
import sharp from 'sharp';
import { execFileSync } from 'child_process';
import { mkdirSync, readdirSync, existsSync } from 'fs';
import path from 'path';

const BG_MIN = 226;

/** Extracts every frame of <dir>/<name>.mp4 (480px high) into <work>/<name>/ once. */
export function extract(dir, work, name) {
  const out = path.join(work, name);
  if (!existsSync(out)) {
    mkdirSync(out, { recursive: true });
    execFileSync('ffmpeg', ['-v', 'error', '-i', path.join(dir, `${name}.mp4`),
      '-vf', 'scale=-2:480', path.join(out, 'f%03d.png')]);
  }
  return readdirSync(out).filter(f => f.endsWith('.png')).sort().map(f => path.join(out, f));
}

/** RGBA buffer with the white background cleared + figure stats. */
export async function cutout(file) {
  const { data, info } = await sharp(file).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const { width: W, height: H } = info;
  const bg = new Uint8Array(W * H);
  const minC = (i) => Math.min(data[i * 4], data[i * 4 + 1], data[i * 4 + 2]);
  const q = new Int32Array(W * H);
  let qh = 0, qt = 0;
  const push = (i) => { if (!bg[i] && minC(i) >= BG_MIN) { bg[i] = 1; q[qt++] = i; } };
  for (let x = 0; x < W; x++) { push(x); push((H - 1) * W + x); }
  for (let y = 0; y < H; y++) { push(y * W); push(y * W + W - 1); }
  while (qh < qt) {
    const i = q[qh++], x = i % W, y = (i / W) | 0;
    if (x > 0) push(i - 1); if (x < W - 1) push(i + 1);
    if (y > 0) push(i - W); if (y < H - 1) push(i + W);
  }
  // Background pockets enclosed by the figure (between sword arm and cape)
  // aren't reachable from the border: clear larger near-pure-white islands.
  const seen = new Uint8Array(W * H);
  for (let start = 0; start < W * H; start++) {
    if (bg[start] || seen[start] || minC(start) < 242) continue;
    const comp = [];
    seen[start] = 1; comp.push(start);
    for (let k = 0; k < comp.length; k++) {
      const i = comp[k], x = i % W, y = (i / W) | 0;
      for (const n of [x > 0 ? i - 1 : -1, x < W - 1 ? i + 1 : -1, y > 0 ? i - W : -1, y < H - 1 ? i + W : -1]) {
        if (n >= 0 && !seen[n] && !bg[n] && minC(n) >= 242) { seen[n] = 1; comp.push(n); }
      }
    }
    if (comp.length >= 60) for (const i of comp) bg[i] = 1;
  }
  let x0 = W, y0 = H, x1 = -1, y1 = -1;
  for (let i = 0; i < W * H; i++) {
    if (bg[i]) { data[i * 4 + 3] = 0; continue; }
    // soft edge: whitish subject pixels next to the background fade out
    const x = i % W, y = (i / W) | 0;
    const nearBg = (x > 0 && bg[i - 1]) || (x < W - 1 && bg[i + 1]) || (y > 0 && bg[i - W]) || (y < H - 1 && bg[i + W]);
    if (nearBg) data[i * 4 + 3] = Math.round(255 * Math.min(1, Math.max(0.25, (255 - minC(i)) / 60)));
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
  }
  return { data, W, H, box: { x0, y0, x1, y1 } };
}

export function footX(f) {
  // mean x of opaque pixels in the bottom 8% of the figure
  const { data, W, box } = f;
  const band = Math.max(4, Math.round((box.y1 - box.y0) * 0.08));
  let sx = 0, n = 0;
  for (let y = box.y1 - band; y <= box.y1; y++) for (let x = box.x0; x <= box.x1; x++) {
    if (data[(y * W + x) * 4 + 3] > 128) { sx += x; n++; }
  }
  return n ? sx / n : (box.x0 + box.x1) / 2;
}

