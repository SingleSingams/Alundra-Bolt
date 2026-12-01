// Builds the hero's walk-cycle sheet (public/assets/knight-walk.webp) from
// four AI-generated "walking in place" videos (white background, static
// camera): side (3/4 towards the viewer), front (towards the viewer), back
// (away), profile (true side view).
//
// Per video:
//   1. ffmpeg extracts every frame (scaled to 480px height)
//   2. the white background is flood-filled away from the border
//   3. loop detection: the start s and period P (one full stride cycle, two
//      steps) whose first and last frames match best, while the half-cycle
//      frame differs (so a single step isn't mistaken for the cycle). The
//      generated gait is slow (~2-3 s per cycle at 24 fps); the game plays
//      it back much faster.
//   4. linear drift inside the loop is removed, so frame 8 flows into frame 1
//   5. WALK_FRAMES are sampled evenly over the loop, plus an idle frame (the
//      cycle frame with the legs closest together)
//   6. one pixel scale per direction (figure height = IDLE_HEIGHT, same as
//      knight.webp) and one feet anchor for the whole cycle, so the natural
//      bob/sway of the gait is preserved and nothing jitters
//
// Output rows: 0 side (3/4, faces RIGHT like knight.webp), 1 front, 2 back,
// 3 profile (faces RIGHT).
// Columns 0..WALK_FRAMES-1 walk cycle, last column idle. Frames 312x256,
// feet at y=224, feet centred horizontally.
//
// Usage: node scripts/build-walk-sheet.mjs <dir with side/front/back/profile.mp4> [workdir]
//   env FLIP_SIDE=1 / FLIP_PROFILE=1 mirror that video (when it faces left)
import sharp from 'sharp';
import { execFileSync } from 'child_process';
import { mkdirSync, readdirSync, existsSync } from 'fs';
import path from 'path';

const DIR = process.argv[2];
const WORK = process.argv[3] ?? path.join(DIR, 'work');
if (!DIR) throw new Error('usage: build-walk-sheet.mjs <dir> [workdir]');
// 312px wide: the profile view (cape behind, sword in front) needs the room;
// 13 columns x 312 = 4056px stays under the 4096px mobile texture limit.
const FW = 312, FH = 256, BASELINE_Y = 224, IDLE_HEIGHT = 214;
const WALK_FRAMES = 12;
const COLS = WALK_FRAMES + 1;
// period: search range (frames) for one full stride cycle — measured per
// video (leg-region autocorrelation); the profile gait is about twice as fast.
const ROWS = [
  { name: 'side', flip: process.env.FLIP_SIDE === '1', period: [40, 80] },
  { name: 'front', flip: false, period: [40, 80] },
  { name: 'back', flip: false, period: [40, 80] },
  { name: 'profile', flip: process.env.FLIP_PROFILE === '1', period: [28, 44] },
];
const BG_MIN = 226;

function extract(name) {
  const out = path.join(WORK, name);
  if (!existsSync(out)) {
    mkdirSync(out, { recursive: true });
    execFileSync('ffmpeg', ['-v', 'error', '-i', path.join(DIR, `${name}.mp4`),
      '-vf', 'scale=-2:480', path.join(out, 'f%03d.png')]);
  }
  return readdirSync(out).filter(f => f.endsWith('.png')).sort().map(f => path.join(out, f));
}

/** RGBA buffer with the white background cleared + figure stats. */
async function cutout(file) {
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

function footX(f) {
  // mean x of opaque pixels in the bottom 8% of the figure
  const { data, W, box } = f;
  const band = Math.max(4, Math.round((box.y1 - box.y0) * 0.08));
  let sx = 0, n = 0;
  for (let y = box.y1 - band; y <= box.y1; y++) for (let x = box.x0; x <= box.x1; x++) {
    if (data[(y * W + x) * 4 + 3] > 128) { sx += x; n++; }
  }
  return n ? sx / n : (box.x0 + box.x1) / 2;
}

function legSpread(f) {
  // width of the opaque span in the bottom 20% (legs apart = wide)
  const { data, W, box } = f;
  const band = Math.round((box.y1 - box.y0) * 0.2);
  let minX = W, maxX = 0;
  for (let y = box.y1 - band; y <= box.y1 - 2; y++) for (let x = box.x0; x <= box.x1; x++) {
    if (data[(y * W + x) * 4 + 3] > 128) { if (x < minX) minX = x; if (x > maxX) maxX = x; }
  }
  return maxX - minX;
}

/** Small grey thumbnail of the lower body (legs carry the gait signal). */
async function legThumb(f, union) {
  const w = union.x1 - union.x0 + 1, h = union.y1 - union.y0 + 1;
  const top = union.y0 + Math.round(h * 0.45);
  const img = sharp(f.data, { raw: { width: f.W, height: f.H, channels: 4 } })
    .extract({ left: union.x0, top, width: w, height: union.y1 - top + 1 })
    .flatten({ background: '#ffffff' }).greyscale().resize(32, 32, { fit: 'fill' });
  return new Float32Array(await img.raw().toBuffer());
}

const diff = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += Math.abs(a[i] - b[i]); return s / a.length; };

const sheet = [];
for (const [row, spec] of ROWS.entries()) {
  const files = extract(spec.name);
  const frames = [];
  for (const f of files) frames.push(await cutout(f));
  const union = frames.reduce((u, f) => ({
    x0: Math.min(u.x0, f.box.x0), y0: Math.min(u.y0, f.box.y0),
    x1: Math.max(u.x1, f.box.x1), y1: Math.max(u.y1, f.box.y1),
  }), { x0: 1e9, y0: 1e9, x1: -1, y1: -1 });
  const thumbs = [];
  for (const f of frames) thumbs.push(await legThumb(f, union));

  // loop search
  let best = null;
  for (let P = spec.period[0]; P <= spec.period[1]; P++) {
    for (let s = 0; s + P < frames.length; s++) {
      const close = diff(thumbs[s], thumbs[s + P]);
      const half = diff(thumbs[s], thumbs[s + Math.round(P / 2)]);
      const score = close / (half + 1);
      if (!best || score < best.score) best = { s, P, score, close, half };
    }
  }
  const { s, P } = best;
  console.log(spec.name, `frames=${frames.length} loop start=${s} period=${P}`, best.score.toFixed(3));

  // drift correction across the loop
  const fx = frames.map(footX);
  const dx = fx[s + P] - fx[s];
  const dy = frames[s + P].box.y1 - frames[s].box.y1;

  const picks = [];
  for (let k = 0; k < WALK_FRAMES; k++) picks.push(s + Math.round((k * P) / WALK_FRAMES));
  let idle = picks[0], idleSpread = Infinity;
  for (let i = s; i < s + P; i++) { const sp = legSpread(frames[i]); if (sp < idleSpread) { idleSpread = sp; idle = i; } }
  picks.push(idle);

  const cycle = picks.slice(0, WALK_FRAMES);
  const heights = cycle.map(i => frames[i].box.y1 - frames[i].box.y0 + 1);
  const scale = IDLE_HEIGHT / Math.max(...heights);
  const anchorX = cycle.reduce((a, i) => a + fx[i] - dx * ((i - s) / P), 0) / WALK_FRAMES;
  const anchorY = Math.max(...cycle.map(i => frames[i].box.y1 - dy * ((i - s) / P)));

  for (const [col, i] of picks.entries()) {
    const f = frames[i];
    const t = (i - s) / P;
    const shiftX = -dx * t, shiftY = -dy * t;
    const { x0, y0, x1, y1 } = f.box;
    const w = x1 - x0 + 1, h = y1 - y0 + 1;
    const pw = Math.round(w * scale), ph = Math.round(h * scale);
    let buf = sharp(f.data, { raw: { width: f.W, height: f.H, channels: 4 } })
      .extract({ left: x0, top: y0, width: w, height: h })
      .resize(pw, ph, { kernel: 'lanczos3' });
    if (spec.flip) buf = buf.flop();
    buf = await buf.png().toBuffer();
    // position of the figure's box relative to the cycle anchor
    let relX = (x0 + shiftX - anchorX) * scale;
    if (spec.flip) relX = -(x1 + shiftX - anchorX) * scale;
    const relY = (y1 + shiftY - anchorY) * scale; // 0 at the lowest foot
    let left = Math.round(FW / 2 + relX);
    let top = Math.round(BASELINE_Y + relY - ph);
    // clamping would shift this frame against the others (visible jitter)
    if (left < 0 || left + pw > FW || top < 0) console.warn(`  ${spec.name} col ${col} clipped (left=${left} w=${pw} top=${top})`);
    left = Math.max(0, Math.min(FW - pw, left));
    top = Math.max(0, Math.min(FH - ph, top));
    sheet.push({ input: buf, left: col * FW + left, top: row * FH + top });
  }
  console.log(spec.name, 'picked', picks.join(','), 'scale', scale.toFixed(3));
}

await sharp({ create: { width: FW * COLS, height: FH * ROWS.length, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
  .composite(sheet).webp({ quality: 86, alphaQuality: 90 }).toFile('public/assets/knight-walk.webp');
console.log('wrote public/assets/knight-walk.webp');
