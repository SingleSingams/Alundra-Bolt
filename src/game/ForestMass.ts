/**
 * Renders the non-walkable part of a path zone (ZonePaths) as dense forest:
 * one baked canvas texture of painted oaks (below everything standing), real
 * y-sorted trees only where a canopy reaches over a path (the hero can walk
 * behind those — they fade like every other tree), and merged invisible
 * blockers. Far from the paths the canopy darkens into deep forest.
 */
import * as Phaser from 'phaser';
import { TILE_SIZE } from './constants';
import { solidRects, PATH_TILES, type WalkMask } from './ZonePaths';
import { drawTree, TREE_POSITIONS } from './WorldBuilder';

const T = TILE_SIZE;
const KEY_PREFIX = 'forest-mass-';

/** Frees the baked texture of the previous zone (call on zone change). */
export function removeForestMass(scene: Phaser.Scene): void {
  for (const key of scene.textures.getTextureKeys()) if (key.startsWith(KEY_PREFIX)) scene.textures.remove(key);
}

export function placeForestMass(
  scene: Phaser.Scene,
  treeGroup: Phaser.GameObjects.Group,
  decorGroup: Phaser.GameObjects.Group,
  obstacles: Phaser.Physics.Arcade.StaticGroup,
  mask: WalkMask,
  zone: string,
  tints: number[],
): void {
  const N = PATH_TILES;
  TREE_POSITIONS.length = 0;
  const walk = (x: number, y: number) => x >= 0 && y >= 0 && x < N && y < N && mask[y * N + x] === 1;
  // seeded jitter per zone
  let h = 2166136261;
  for (let i = 0; i < zone.length; i++) h = Math.imul(h ^ zone.charCodeAt(i), 16777619) >>> 0;
  const rnd = () => { h = (Math.imul(h, 1664525) + 1013904223) >>> 0; return h / 4294967296; };

  // 1) blockers
  if (!scene.textures.exists('_blocker')) {
    const g = scene.add.graphics();
    g.fillStyle(0xffffff, 0); g.fillRect(0, 0, 2, 2);
    g.generateTexture('_blocker', 2, 2); g.destroy();
  }
  for (const r of solidRects(mask, N)) {
    const b = obstacles.create(r.x * T + (r.w * T) / 2, r.y * T + (r.h * T) / 2, '_blocker') as Phaser.Physics.Arcade.Image;
    b.setDisplaySize(r.w * T, r.h * T).setVisible(false);
    b.refreshBody();
  }

  // distance (in tiles) from the paths, for the deep-forest shade
  const dist = new Int16Array(N * N).fill(99);
  const q: number[] = [];
  for (let i = 0; i < N * N; i++) if (mask[i]) { dist[i] = 0; q.push(i); }
  for (let k = 0; k < q.length; k++) {
    const i = q[k], x = i % N;
    for (const j of [x > 0 ? i - 1 : -1, x < N - 1 ? i + 1 : -1, i - N, i + N]) {
      if (j < 0 || j >= N * N || dist[j] <= dist[i] + 1) continue;
      dist[j] = dist[i] + 1;
      q.push(j);
    }
  }

  // 2) trees: sprites where the canopy hangs over a path, the rest baked
  removeForestMass(scene);
  const key = `${KEY_PREFIX}${zone}`;
  const tex = scene.textures.createCanvas(key, N * T, N * T);
  const src = scene.textures.exists('decor-tree') ? scene.textures.get('decor-tree').getSourceImage() as HTMLImageElement : null;
  if (!tex || !src) return;
  const ctx = tex.getContext();
  // the forest floor under the canopy gaps
  ctx.fillStyle = 'rgba(14,30,16,0.92)';
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (!walk(x, y)) ctx.fillRect(x * T, y * T, T, T);

  const baked: Array<{ x: number; y: number; s: number; flip: boolean }> = [];
  for (let ty = 0; ty < N; ty++) {
    for (let tx = 0; tx < N; tx++) {
      if (walk(tx, ty)) continue;
      // one oak per tile at the path edge, sparser deep inside (the canopy closes anyway)
      if (dist[ty * N + tx] > 2 && rnd() < 0.45) continue;
      const x = tx * T + T / 2 + (rnd() - 0.5) * 14;
      const y = ty * T + T / 2 + (rnd() - 0.5) * 10;
      const s = 0.5 + rnd() * 0.18;
      const flip = rnd() < 0.5;
      // a canopy right over a path must sort with the hero (he walks behind
      // it); further back the tips only brush the path and stay baked
      let overPath = false;
      for (let dy = 1; dy <= 2 && !overPath; dy++) for (let dx = -1; dx <= 1; dx++) if (walk(tx + dx, ty - dy)) { overPath = true; break; }
      if (overPath && rnd() < 0.35) continue; // gaps keep the edge airy (and the object count low)
      if (overPath) {
        // no contact shadow: it would lie under the baked forest layer anyway
        drawTree(scene, treeGroup, x, y, s, flip, tints[Math.floor(rnd() * tints.length)], false);
        TREE_POSITIONS.push({ x, y });
      } else baked.push({ x, y, s, flip });
    }
  }
  baked.sort((a, b) => a.y - b.y);
  for (const t of baked) {
    const w = src.width * t.s, hgt = src.height * t.s;
    ctx.save();
    ctx.translate(t.x, t.y + 10);
    if (t.flip) ctx.scale(-1, 1);
    ctx.drawImage(src, -w / 2, -hgt * 0.95, w, hgt);
    ctx.restore();
  }
  // deep forest: darker the further from the paths (only over painted pixels)
  ctx.globalCompositeOperation = 'source-atop';
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const d = dist[y * N + x];
    if (d < 2) continue;
    ctx.fillStyle = `rgba(6,20,10,${Math.min(0.5, 0.12 + (d - 2) * 0.09)})`;
    ctx.fillRect(x * T - T / 2, y * T - T, T * 2, T * 2);
  }
  ctx.globalCompositeOperation = 'source-over';
  tex.refresh();
  decorGroup.add(scene.add.image(0, 0, key).setOrigin(0, 0).setDepth(0.42));
}
