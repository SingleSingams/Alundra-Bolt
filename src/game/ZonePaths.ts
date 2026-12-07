/**
 * Fixed paths for the outdoor zones (forest, Silberufer): instead of an open
 * rectangle sprinkled with trees, the zone is dense forest/thicket with a
 * winding road from the west exit to the east exit, open clearings, and side
 * paths to everything that must be reachable (NPCs, quest spots, shards,
 * enemies, chests...). Pure logic — MainScene/WorldBuilder render the mask
 * (trees baked into one texture, real trees along the path edges) and block
 * the rest. Unit-tested in ZonePaths.test.ts.
 */

export interface ZonePathSpec {
  /** waypoints of the main road in tiles, from the west to the east exit */
  road: Array<[number, number]>;
  /** road width in tiles */
  roadWidth: number;
  /** width of the side paths to points that must be reachable */
  branchWidth: number;
  /** extra open areas (tiles, radius) besides the zone's own clearings */
  open?: Array<{ tx: number; ty: number; r: number }>;
}

export const PATH_TILES = 44;

/** 1 = walkable. Index ty * size + tx. */
export type WalkMask = Uint8Array;

function stampDisc(mask: WalkMask, size: number, cx: number, cy: number, r: number): void {
  const r2 = r * r;
  for (let y = Math.floor(cy - r); y <= Math.ceil(cy + r); y++)
    for (let x = Math.floor(cx - r); x <= Math.ceil(cx + r); x++) {
      if (x < 0 || y < 0 || x >= size || y >= size) continue;
      const dx = x + 0.5 - (cx + 0.5), dy = y + 0.5 - (cy + 0.5);
      if (dx * dx + dy * dy <= r2) mask[y * size + x] = 1;
    }
}

function stampLine(mask: WalkMask, size: number, a: [number, number], b: [number, number], width: number): void {
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const steps = Math.max(1, Math.ceil(len * 2));
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    stampDisc(mask, size, a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, width / 2);
  }
}

/** Tiles reachable from (sx, sy) over walkable tiles (4-neighbourhood). */
export function reachableTiles(mask: WalkMask, size: number, sx: number, sy: number): Uint8Array {
  const seen = new Uint8Array(size * size);
  if (!mask[sy * size + sx]) return seen;
  const q = [sy * size + sx];
  seen[q[0]] = 1;
  for (let h = 0; h < q.length; h++) {
    const i = q[h], x = i % size;
    for (const j of [x > 0 ? i - 1 : -1, x < size - 1 ? i + 1 : -1, i - size, i + size]) {
      if (j < 0 || j >= size * size || seen[j] || !mask[j]) continue;
      seen[j] = 1;
      q.push(j);
    }
  }
  return seen;
}

/**
 * Builds the walkable mask: road, clearings, then a side path from the
 * nearest reachable tile to every point in `mustReach` that isn't reachable
 * yet (a gentle bend, not a ruler-straight corridor).
 */
export interface WalkLayout {
  mask: WalkMask;
  /** side paths as tile polylines (drawn as trodden tracks) */
  branches: Array<Array<[number, number]>>;
}

export function buildWalkMask(
  spec: ZonePathSpec,
  clearings: Array<{ tx: number; ty: number; r: number }>,
  mustReach: Array<[number, number]>,
  size = PATH_TILES,
): WalkLayout {
  const mask: WalkMask = new Uint8Array(size * size);
  const branches: Array<Array<[number, number]>> = [];
  for (let i = 1; i < spec.road.length; i++) stampLine(mask, size, spec.road[i - 1], spec.road[i], spec.roadWidth);
  for (const c of [...clearings, ...(spec.open ?? [])]) stampDisc(mask, size, c.tx, c.ty, c.r + 0.5);
  const [sx, sy] = spec.road[0];
  // closest first, so later branches can hang off earlier ones
  const pending = mustReach
    .map(p => [Math.max(0, Math.min(size - 1, Math.round(p[0]))), Math.max(0, Math.min(size - 1, Math.round(p[1])))] as [number, number])
    .sort((a, b) => Math.hypot(a[0] - 22, a[1] - 22) - Math.hypot(b[0] - 22, b[1] - 22));
  for (const [px, py] of pending) {
    stampDisc(mask, size, px, py, 1.6);
    const reach = reachableTiles(mask, size, Math.round(sx), Math.round(sy));
    if (reach[py * size + px]) continue;
    // nearest reachable tile
    let best = -1, bestD = Infinity;
    for (let i = 0; i < size * size; i++) {
      if (!reach[i]) continue;
      const d = Math.hypot((i % size) - px, Math.floor(i / size) - py);
      if (d < bestD) { bestD = d; best = i; }
    }
    if (best < 0) continue;
    const bx = best % size, by = Math.floor(best / size);
    // a bend: go via a point pushed sideways from the straight line
    const mx = (px + bx) / 2 + (by - py) * 0.18, my = (py + by) / 2 + (px - bx) * 0.18;
    stampLine(mask, size, [px, py], [mx, my], spec.branchWidth);
    stampLine(mask, size, [mx, my], [bx, by], spec.branchWidth);
    branches.push([[bx, by], [mx, my], [px, py]]);
  }
  return { mask, branches };
}

/** Solid tiles merged into rectangles (few static bodies). */
export function solidRects(mask: WalkMask, size = PATH_TILES): Array<{ x: number; y: number; w: number; h: number }> {
  const used = new Uint8Array(size * size);
  const free = (x: number, y: number) => !mask[y * size + x] && !used[y * size + x];
  const out: Array<{ x: number; y: number; w: number; h: number }> = [];
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      if (!free(x, y)) continue;
      let w = 1;
      while (x + w < size && free(x + w, y)) w++;
      let h = 1;
      outer: while (y + h < size) {
        for (let k = 0; k < w; k++) if (!free(x + k, y + h)) break outer;
        h++;
      }
      for (let yy = y; yy < y + h; yy++) for (let xx = x; xx < x + w; xx++) used[yy * size + xx] = 1;
      out.push({ x, y, w, h });
    }
  return out;
}

/**
 * Everything in a zone that must be reachable on foot: NPCs, enemies,
 * hearts, shards, the secret wall, Arthos' traces, side-quest spots
 * (fetch items, catchable critters, the guardian) and the zone centre
 * (default arrival point). Values are tiles.
 */
export function zonePathTargets(
  zone: string,
  cfg: {
    npcs: Array<{ x: number; y: number }>;
    enemySpawns: Array<{ tx: number; ty: number }>;
    heartSpawns: Array<{ tx: number; ty: number }>;
    shards?: Array<{ tx: number; ty: number }>;
    secretWall?: { tx: number; ty: number };
  },
  story: {
    traces: Array<{ zone: string; tx: number; ty: number }>;
    quests: Array<{
      fetch?: { zone: string; spots: Array<{ tx: number; ty: number }> };
      catch?: { zone: string; spots: Array<[number, number]> };
      guardian?: { zone: string; tx: number; ty: number };
    }>;
  },
  tile: number,
  extra: Array<[number, number]> = [],
): Array<[number, number]> {
  const half = (PATH_TILES * tile) / 2;
  const out: Array<[number, number]> = [[PATH_TILES / 2, PATH_TILES / 2], ...extra];
  for (const n of cfg.npcs) out.push([Math.floor(n.x / tile), Math.floor(n.y / tile)]);
  for (const e of cfg.enemySpawns) out.push([e.tx, e.ty]);
  for (const h of cfg.heartSpawns) out.push([h.tx, h.ty]);
  for (const s of cfg.shards ?? []) out.push([s.tx, s.ty]);
  if (cfg.secretWall) out.push([cfg.secretWall.tx, cfg.secretWall.ty + 1]);
  for (const t of story.traces) if (t.zone === zone) out.push([t.tx, t.ty]);
  for (const q of story.quests) {
    if (q.fetch?.zone === zone) for (const s of q.fetch.spots) out.push([s.tx, s.ty]);
    if (q.catch?.zone === zone) for (const [dx, dy] of q.catch.spots) out.push([Math.floor((half + dx) / tile), Math.floor((half + dy) / tile)]);
    if (q.guardian?.zone === zone) out.push([q.guardian.tx, q.guardian.ty]);
  }
  return out;
}

/** Nearest walkable tile to (tx, ty) (a save from before the paths existed). */
export function nearestWalkable(mask: WalkMask, tx: number, ty: number, size = PATH_TILES): [number, number] {
  const ok = (x: number, y: number) => x >= 0 && y >= 0 && x < size && y < size && mask[y * size + x] === 1;
  if (ok(tx, ty)) return [tx, ty];
  for (let r = 1; r < size; r++)
    for (let dy = -r; dy <= r; dy++)
      for (let dx = -r; dx <= r; dx++)
        if (Math.max(Math.abs(dx), Math.abs(dy)) === r && ok(tx + dx, ty + dy)) return [tx + dx, ty + dy];
  return [size >> 1, size >> 1];
}
