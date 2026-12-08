// Cuts enemy animations out of AI "2x2 grid" videos (four creatures on white,
// one per quadrant, see scripts/build-anim-grid.mjs) and writes each enemy's
// sheet: public/assets/<key>.webp = one row of 256x256 frames
//   [0] idle (the original painted sprite — or, if the motion needed a slightly
//       smaller scale to fit 256px, the video's first frame at that scale)
//   [1..WALK]  walk cycle (loop-detected, drift-free)
//   [..]       attack (wind-up → strike → recover), if an attack video is given
// Feet stay on y=224 and the figure keeps the size of the original sprite, so
// every existing scale/offset in the game still fits.
//
// Usage:
//   node scripts/build-enemy-anims.mjs <workdir> walk   <video.mp4> <q0|-> <q1|-> <q2|-> <q3|->
//   node scripts/build-enemy-anims.mjs <workdir> attack <video.mp4> <q0|-> <q1|-> <q2|-> <q3|->
//   node scripts/build-enemy-anims.mjs <workdir> walk   <video.mp4> <key>     (one creature, whole frame)
//   node scripts/build-enemy-anims.mjs <workdir> attack <video.mp4> <key> [@f1,f2,f3,f4,f5,f6]  (hand-picked frames)
//   node scripts/build-enemy-anims.mjs <workdir> sheet  <key> [<key> ...]
// q0..q3 = enemy keys for top-left, top-right, bottom-left, bottom-right.
// A single key means a one-creature video (build-anim-grid.mjs SINGLE mode).
import sharp from 'sharp';
import path from 'path';
import { execFileSync } from 'child_process';
import { mkdirSync, existsSync, readdirSync, writeFileSync, readFileSync } from 'fs';
import { cutout, footX } from './lib/video-frames.mjs';

const [WORK, MODE, ...ARGS] = process.argv.slice(2);
if (!WORK || !MODE) throw new Error('see usage in the header');
const FRAME = 256, FEET_Y = 224;
const WALK_FRAMES = 8, ATTACK_FRAMES = 6;

/** Opaque bounding box of frame 0 of the current sprite (target size). */
async function spriteBox(key) {
  const { data, info } = await sharp(`art-src/sprites/${key}.webp`)
    .extract({ left: 0, top: 0, width: FRAME, height: FRAME }).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  let x0 = FRAME, y0 = FRAME, x1 = -1, y1 = -1;
  for (let y = 0; y < info.height; y++) for (let x = 0; x < info.width; x++) {
    if (data[(y * info.width + x) * 4 + 3] > 64) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  }
  return { x0, y0, x1, y1, w: x1 - x0 + 1, h: y1 - y0 + 1 };
}

function extractQuadrants(video, dir, single) {
  const probe = execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', video]).toString().trim();
  const [W, H] = probe.split(',').map(Number);
  const out = [];
  if (single) {
    const qd = path.join(dir, 'full');
    if (!existsSync(qd)) {
      mkdirSync(qd, { recursive: true });
      execFileSync('ffmpeg', ['-v', 'error', '-i', video, '-vf', 'scale=-2:640', path.join(qd, 'f%03d.png')]);
    }
    return [readdirSync(qd).filter(f => f.endsWith('.png')).sort().map(f => path.join(qd, f))];
  }
  for (let q = 0; q < 4; q++) {
    const qd = path.join(dir, `q${q}`);
    if (!existsSync(qd)) {
      mkdirSync(qd, { recursive: true });
      const cx = (q % 2) * (W / 2), cy = Math.floor(q / 2) * (H / 2);
      execFileSync('ffmpeg', ['-v', 'error', '-i', video, '-vf', `crop=${W / 2}:${H / 2}:${cx}:${cy},scale=-2:480`, path.join(qd, 'f%03d.png')]);
    }
    out.push(readdirSync(qd).filter(f => f.endsWith('.png')).sort().map(f => path.join(qd, f)));
  }
  return out;
}

async function thumb(f, union) {
  const w = union.x1 - union.x0 + 1, h = union.y1 - union.y0 + 1;
  return new Float32Array(await sharp(f.data, { raw: { width: f.W, height: f.H, channels: 4 } })
    .extract({ left: union.x0, top: union.y0, width: w, height: h })
    .flatten({ background: '#ffffff' }).greyscale().resize(32, 32, { fit: 'fill' }).raw().toBuffer());
}
const diff = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += Math.abs(a[i] - b[i]); return s / a.length; };

/**
 * Places frames on 256px canvases: one scale, one feet anchor for the set.
 * The scale matches the painted sprite's height unless the motion (claws,
 * tail, a raised head) would leave the frame — then the whole set, the idle
 * pose included, shrinks a little so nothing gets clipped.
 */
function fitScale(frames, picks, key, anchor, target) {
  const f0 = frames[0];
  let scale = target.h / (f0.box.y1 - f0.box.y0 + 1);
  for (const { i, shiftX = 0, shiftY = 0 } of picks) {
    const { x0, y0, x1 } = frames[i].box;
    const ext = Math.max(anchor.x - (x0 + shiftX), x1 + shiftX - anchor.x);
    scale = Math.min(scale, (FRAME / 2 - 4) / ext, (FEET_Y - 4) / (anchor.y - (y0 + shiftY)));
  }
  return scale;
}

async function normalise(frames, picks, key, anchor, scale) {
  const target = await spriteBox(key);
  const targetFootX = (target.x0 + target.x1) / 2;
  const outs = [];
  for (const { i, shiftX = 0, shiftY = 0 } of picks) {
    const f = frames[i];
    const { x0, y0, x1, y1 } = f.box;
    const w = x1 - x0 + 1, h = y1 - y0 + 1;
    const pw = Math.max(1, Math.round(w * scale)), ph = Math.max(1, Math.round(h * scale));
    const img = await sharp(f.data, { raw: { width: f.W, height: f.H, channels: 4 } })
      .extract({ left: x0, top: y0, width: w, height: h }).resize(pw, ph, { kernel: 'lanczos3' }).png().toBuffer();
    let left = Math.round(targetFootX + (x0 + shiftX - anchor.x) * scale);
    let top = Math.round(FEET_Y + (y1 + shiftY - anchor.y) * scale - ph);
    // crop what sticks out of the 256 frame (a lunge may reach past it)
    const cl = Math.max(0, -left), ct = Math.max(0, -top);
    const cw = Math.min(pw - cl, FRAME - Math.max(0, left)), ch = Math.min(ph - ct, FRAME - Math.max(0, top));
    let input = img;
    if (cl || ct || cw < pw || ch < ph) input = await sharp(img).extract({ left: cl, top: ct, width: Math.max(1, cw), height: Math.max(1, ch) }).png().toBuffer();
    left = Math.max(0, left); top = Math.max(0, top);
    outs.push(await sharp({ create: { width: FRAME, height: FRAME, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
      .composite([{ input, left, top }]).png().toBuffer());
  }
  return outs;
}

async function processVideo(mode, video, keys, framePicks) {
  const vdir = path.join(WORK, path.basename(video, '.mp4'));
  const quads = extractQuadrants(video, vdir, keys.length === 1);
  for (const [q, key] of keys.entries()) {
    if (!key || key === '-') continue;
    const frames = [];
    for (const file of quads[q]) frames.push(await cutout(file));
    const union = frames.reduce((u, f) => ({
      x0: Math.min(u.x0, f.box.x0), y0: Math.min(u.y0, f.box.y0), x1: Math.max(u.x1, f.box.x1), y1: Math.max(u.y1, f.box.y1),
    }), { x0: 1e9, y0: 1e9, x1: -1, y1: -1 });
    const thumbs = [];
    for (const f of frames) thumbs.push(await thumb(f, union));
    const fx = frames.map(footX);
    let picks, anchor;
    if (mode === 'walk') {
      // one full cycle: start s and period P whose ends match, half differs
      let best = null;
      for (let P = 10; P <= Math.min(64, frames.length - 2); P++) {
        for (let s = 2; s + P < frames.length; s++) {
          const close = diff(thumbs[s], thumbs[s + P]);
          const half = diff(thumbs[s], thumbs[s + Math.round(P / 2)]);
          const score = close / (half + 1);
          if (!best || score < best.score) best = { s, P, score, close, half };
        }
      }
      const { s, P } = best;
      const dx = fx[s + P] - fx[s], dy = frames[s + P].box.y1 - frames[s].box.y1;
      picks = [];
      for (let k = 0; k < WALK_FRAMES; k++) {
        const i = s + Math.round((k * P) / WALK_FRAMES), t = (i - s) / P;
        picks.push({ i, shiftX: -dx * t, shiftY: -dy * t });
      }
      const cx = (p) => (frames[p.i].box.x0 + frames[p.i].box.x1) / 2 + p.shiftX;
      anchor = { x: picks.reduce((a, p) => a + cx(p), 0) / picks.length, y: Math.max(...picks.map(p => frames[p.i].box.y1 + p.shiftY)) };
      console.log(key, 'walk', `frames=${frames.length} loop s=${s} P=${P} score=${best.score.toFixed(3)} motion=${best.half.toFixed(1)}`);
    } else {
      // attack: the frame that differs most from the rest pose is the strike;
      // wind-up before it, recovery after — or a hand-picked list (@a,b,c,...)
      // when the video wanders (a second swing, a turn, a long hold)
      const rest = thumbs[0];
      const d = thumbs.map(t => diff(t, rest));
      let peak = 0;
      for (let i = 1; i < d.length; i++) if (d[i] > d[peak]) peak = i;
      let start = peak; while (start > 0 && d[start - 1] > d[peak] * 0.18) start--;
      let end = peak; while (end < d.length - 1 && d[end + 1] > d[peak] * 0.25) end++;
      const seq = framePicks ?? [start, Math.round((start + peak) / 2), peak, Math.round((peak * 2 + end) / 3), Math.round((peak + end * 2) / 3), end];
      if (seq.length !== ATTACK_FRAMES) throw new Error(`attack needs ${ATTACK_FRAMES} frames, got ${seq.length}`);
      picks = seq.map(i => ({ i }));
      anchor = { x: (frames[0].box.x0 + frames[0].box.x1) / 2, y: frames[0].box.y1 };
      console.log(key, 'attack', `frames=${frames.length} start=${start} peak=${peak} end=${end} strength=${d[peak].toFixed(1)}`);
    }
    const target = await spriteBox(key);
    let scale = fitScale(frames, picks, key, anchor, target);
    // the strike keeps the walk cycle's scale (same start image, same video size)
    // (a lunge or muzzle flash that leaves the 256px frame is cropped rather
    // than shrinking the creature mid-strike)
    const walkMeta = path.join(WORK, 'out', key, 'walk', 'meta.json');
    if (mode === 'attack' && existsSync(walkMeta)) scale = JSON.parse(readFileSync(walkMeta, 'utf8')).scale ?? scale;
    const outs = await normalise(frames, picks, key, anchor, scale);
    const dir = path.join(WORK, 'out', key, mode);
    mkdirSync(dir, { recursive: true });
    outs.forEach((b, k) => writeFileSync(path.join(dir, `${String(k).padStart(2, '0')}.png`), b));
    writeFileSync(path.join(dir, 'meta.json'), JSON.stringify({ frames: outs.length, scale }));
    // shrunk to fit: the idle pose comes from the video's first frame (= the
    // painted sprite) at the same scale, so standing and walking match
    const full = target.h / (frames[0].box.y1 - frames[0].box.y0 + 1);
    if (mode === 'walk' && scale < full * 0.995) {
      const f0 = frames[0].box;
      const [idle] = await normalise(frames, [{ i: 0 }], key, { x: (f0.x0 + f0.x1) / 2, y: f0.y1 }, scale);
      writeFileSync(path.join(WORK, 'out', key, 'idle.png'), idle);
      console.log(key, `scaled to ${(scale / full * 100).toFixed(1)}% to fit the frame; idle rebuilt`);
    }
  }
}

async function buildSheet(keys) {
  for (const key of keys) {
    const idle = path.join(WORK, 'out', key, 'idle.png');
    const parts = [existsSync(idle) ? readFileSync(idle)
      : await sharp(`art-src/sprites/${key}.webp`).extract({ left: 0, top: 0, width: FRAME, height: FRAME }).png().toBuffer()];
    const counts = { walk: 0, attack: 0 };
    for (const mode of ['walk', 'attack']) {
      const dir = path.join(WORK, 'out', key, mode);
      if (!existsSync(dir)) continue;
      const files = readdirSync(dir).filter(f => f.endsWith('.png')).sort();
      counts[mode] = files.length;
      for (const f of files) parts.push(readFileSync(path.join(dir, f)));
    }
    await sharp({ create: { width: FRAME * parts.length, height: FRAME, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
      .composite(parts.map((input, i) => ({ input, left: i * FRAME, top: 0 })))
      .webp({ quality: 84, alphaQuality: 90 }).toFile(`public/assets/${key}.webp`);
    console.log(key, 'sheet', parts.length, 'frames', JSON.stringify(counts));
  }
}

if (MODE === 'walk' || MODE === 'attack') {
  const rest = ARGS.slice(1);
  const pick = rest.find(a => a.startsWith('@'));
  await processVideo(MODE, ARGS[0], rest.filter(a => !a.startsWith('@')).slice(0, 4),
    pick ? pick.slice(1).split(',').map(Number) : null);
}
else if (MODE === 'sheet') await buildSheet(ARGS);
else throw new Error(`unknown mode ${MODE}`);
