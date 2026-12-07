/**
 * Labyrinth layouts for the dungeon zones (pure logic, unit-tested).
 *
 * The 44×44 tile map is a grid of 10×10 maze cells: every cell is 3×3 floor
 * tiles and wall lines run between them (tile x/y = 1 + 4k), so corridors
 * are three tiles wide — room for a fight and for the touch thumb. Rooms
 * (halls, puzzle rooms, vaults) are carved first as open areas with doors on
 * fixed sides; a door may hold a gate (opened by a puzzle). The maze is
 * grown around the rooms with a seeded recursive backtracker, a few extra
 * walls are knocked out (loops — perfect mazes are tedious), and everything
 * outside the rooms is connected. Entrance and exit are on the west/east
 * edge at a given cell row, matching the zone transitions.
 */

export const MAZE_TILES = 44;
export const CELLS = 10;
/** tile index of a cell's first floor column/row */
export const cellTile = (c: number): number => 2 + c * 4;
/** centre tile of a cell */
export const cellCenter = (c: number): number => cellTile(c) + 1;
export const tileToCell = (t: number): number => Math.max(0, Math.min(CELLS - 1, Math.floor((t - 2) / 4)));

export type Side = 'n' | 's' | 'e' | 'w';
export interface MazeDoor {
  side: Side;
  /** cell index along that side: an absolute cell column for n/s, a row for e/w */
  at: number;
  /** a gate id: the door is blocked until the gate opens */
  gate?: string;
}
export interface MazeRoom {
  id: string;
  /** cell rectangle */
  x: number; y: number; w: number; h: number;
  doors: MazeDoor[];
}
export interface MazeSpec {
  seed: string;
  /** cell row of the west entrance / east exit (the zone transitions sit at the middle row) */
  entranceRow: number;
  exitRow: number;
  rooms: MazeRoom[];
  /** share of the remaining inner walls knocked out to make loops (0..1) */
  loops: number;
}
export interface MazeGate {
  id: string;
  /** the three doorway tiles the gate blocks */
  tiles: Array<[number, number]>;
  /** 'h' = across a horizontal wall line (door on n/s), 'v' = vertical line (e/w) */
  orientation: 'h' | 'v';
  /** centre of the doorway in tiles */
  tx: number; ty: number;
}
export interface Maze {
  size: number;
  /** 1 = wall, index ty * size + tx */
  solid: Uint8Array;
  /** room id per tile ('' outside rooms) */
  roomAt: string[];
  rooms: MazeRoom[];
  gates: MazeGate[];
  /** non-room cells with exactly one opening (rewarding to explore) */
  deadEnds: Array<[number, number]>;
  entrance: { tx: number; ty: number };
  exit: { tx: number; ty: number };
}

/** Small seeded RNG (mulberry32 over a string hash). */
export function mazeRng(seed: string): () => number {
  let h = 1779033703 ^ seed.length;
  for (let i = 0; i < seed.length; i++) {
    h = Math.imul(h ^ seed.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  let a = h >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const DIRS: Array<{ side: Side; dx: number; dy: number }> = [
  { side: 'n', dx: 0, dy: -1 }, { side: 's', dx: 0, dy: 1 },
  { side: 'e', dx: 1, dy: 0 }, { side: 'w', dx: -1, dy: 0 },
];

export function buildMaze(spec: MazeSpec): Maze {
  const N = MAZE_TILES;
  const solid = new Uint8Array(N * N).fill(1);
  const roomAt: string[] = new Array(N * N).fill('');
  const idx = (x: number, y: number) => y * N + x;
  const setFloor = (x: number, y: number) => { if (x >= 0 && y >= 0 && x < N && y < N) solid[idx(x, y)] = 0; };
  const rng = mazeRng(spec.seed);

  // which room owns a cell
  const cellRoom: string[][] = Array.from({ length: CELLS }, () => new Array(CELLS).fill(''));
  for (const r of spec.rooms)
    for (let cy = r.y; cy < r.y + r.h; cy++)
      for (let cx = r.x; cx < r.x + r.w; cx++) cellRoom[cy][cx] = r.id;
  const isRoomCell = (cx: number, cy: number) => cellRoom[cy][cx] !== '';

  // 1) every cell's 3×3 floor
  for (let cy = 0; cy < CELLS; cy++)
    for (let cx = 0; cx < CELLS; cx++)
      for (let dy = 0; dy < 3; dy++)
        for (let dx = 0; dx < 3; dx++) setFloor(cellTile(cx) + dx, cellTile(cy) + dy);

  /** open the wall line between two neighbouring cells */
  const openBetween = (ax: number, ay: number, bx: number, by: number): Array<[number, number]> => {
    const tiles: Array<[number, number]> = [];
    if (ay === by) {
      const x = cellTile(Math.min(ax, bx)) + 3;
      for (let d = 0; d < 3; d++) { setFloor(x, cellTile(ay) + d); tiles.push([x, cellTile(ay) + d]); }
    } else {
      const y = cellTile(Math.min(ay, by)) + 3;
      for (let d = 0; d < 3; d++) { setFloor(cellTile(ax) + d, y); tiles.push([cellTile(ax) + d, y]); }
    }
    return tiles;
  };

  // 2) rooms: open halls (inner wall lines and pillars removed)
  for (const r of spec.rooms) {
    const x0 = cellTile(r.x), x1 = cellTile(r.x + r.w - 1) + 2;
    const y0 = cellTile(r.y), y1 = cellTile(r.y + r.h - 1) + 2;
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { setFloor(x, y); roomAt[idx(x, y)] = r.id; }
  }

  // 3) maze over the non-room cells (recursive backtracker, every component)
  const visited: boolean[][] = Array.from({ length: CELLS }, () => new Array(CELLS).fill(false));
  const comp: number[][] = Array.from({ length: CELLS }, () => new Array(CELLS).fill(-1));
  const open = new Set<string>(); // "ax,ay|bx,by" with a<b
  const key = (ax: number, ay: number, bx: number, by: number) =>
    ax < bx || (ax === bx && ay < by) ? `${ax},${ay}|${bx},${by}` : `${bx},${by}|${ax},${ay}`;
  const carve = (ax: number, ay: number, bx: number, by: number) => { open.add(key(ax, ay, bx, by)); openBetween(ax, ay, bx, by); };
  let compId = 0;
  for (let sy = 0; sy < CELLS; sy++) {
    for (let sx = 0; sx < CELLS; sx++) {
      if (visited[sy][sx] || isRoomCell(sx, sy)) continue;
      const stack: Array<[number, number]> = [[sx, sy]];
      visited[sy][sx] = true; comp[sy][sx] = compId;
      while (stack.length) {
        const [cx, cy] = stack[stack.length - 1];
        const options = DIRS.map(d => [cx + d.dx, cy + d.dy] as [number, number])
          .filter(([nx, ny]) => nx >= 0 && ny >= 0 && nx < CELLS && ny < CELLS && !visited[ny][nx] && !isRoomCell(nx, ny));
        if (!options.length) { stack.pop(); continue; }
        const [nx, ny] = options[Math.floor(rng() * options.length)];
        carve(cx, cy, nx, ny);
        visited[ny][nx] = true; comp[ny][nx] = compId;
        stack.push([nx, ny]);
      }
      compId++;
    }
  }
  // join the maze components (rooms can cut the grid apart)
  const parent = Array.from({ length: compId }, (_, i) => i);
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  for (let cy = 0; cy < CELLS; cy++)
    for (let cx = 0; cx < CELLS; cx++) {
      if (isRoomCell(cx, cy)) continue;
      for (const [nx, ny] of [[cx + 1, cy], [cx, cy + 1]] as Array<[number, number]>) {
        if (nx >= CELLS || ny >= CELLS || isRoomCell(nx, ny)) continue;
        const a = find(comp[cy][cx]), b = find(comp[ny][nx]);
        if (a !== b) { parent[a] = b; carve(cx, cy, nx, ny); }
      }
    }

  // 4) loops: knock out a share of the remaining inner walls
  const closed: Array<[number, number, number, number]> = [];
  for (let cy = 0; cy < CELLS; cy++)
    for (let cx = 0; cx < CELLS; cx++) {
      if (isRoomCell(cx, cy)) continue;
      for (const [nx, ny] of [[cx + 1, cy], [cx, cy + 1]] as Array<[number, number]>) {
        if (nx >= CELLS || ny >= CELLS || isRoomCell(nx, ny)) continue;
        if (!open.has(key(cx, cy, nx, ny))) closed.push([cx, cy, nx, ny]);
      }
    }
  for (let i = closed.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [closed[i], closed[j]] = [closed[j], closed[i]]; }
  for (const w of closed.slice(0, Math.round(closed.length * spec.loops))) carve(...w);

  // 5) doors (and gates)
  const gates: MazeGate[] = [];
  for (const r of spec.rooms) {
    for (const d of r.doors) {
      let a: [number, number], b: [number, number];
      if (d.side === 'n') { a = [d.at, r.y]; b = [d.at, r.y - 1]; }
      else if (d.side === 's') { a = [d.at, r.y + r.h - 1]; b = [d.at, r.y + r.h]; }
      else if (d.side === 'e') { a = [r.x + r.w - 1, d.at]; b = [r.x + r.w, d.at]; }
      else { a = [r.x, d.at]; b = [r.x - 1, d.at]; }
      if (b[0] < 0 || b[1] < 0 || b[0] >= CELLS || b[1] >= CELLS) continue; // edge doors = entrance/exit
      const tiles = openBetween(a[0], a[1], b[0], b[1]);
      if (cellRoom[b[1]][b[0]] === '') open.add(key(a[0], a[1], b[0], b[1]));
      if (d.gate) {
        const mid = tiles[1];
        gates.push({ id: d.gate, tiles, orientation: d.side === 'n' || d.side === 's' ? 'h' : 'v', tx: mid[0], ty: mid[1] });
      }
    }
  }

  // 6) entrance (west edge) and exit (east edge)
  const ey = cellTile(spec.entranceRow), xy = cellTile(spec.exitRow);
  for (let d = 0; d < 3; d++) { setFloor(0, ey + d); setFloor(1, ey + d); }
  for (let d = 0; d < 3; d++) for (let x = cellTile(CELLS - 1) + 3; x < N; x++) setFloor(x, xy + d);

  // dead ends: non-room cells with a single opening
  const deadEnds: Array<[number, number]> = [];
  for (let cy = 0; cy < CELLS; cy++)
    for (let cx = 0; cx < CELLS; cx++) {
      if (isRoomCell(cx, cy)) continue;
      if ((cx === 0 && cy === spec.entranceRow) || (cx === CELLS - 1 && cy === spec.exitRow)) continue;
      let openings = 0;
      for (const d of DIRS) {
        const nx = cx + d.dx, ny = cy + d.dy;
        if (nx < 0 || ny < 0 || nx >= CELLS || ny >= CELLS) continue;
        // an opening = the middle tile of the wall line between the cells is floor
        const mx = d.dx ? cellTile(Math.min(cx, nx)) + 3 : cellTile(cx) + 1;
        const my = d.dy ? cellTile(Math.min(cy, ny)) + 3 : cellTile(cy) + 1;
        if (!solid[idx(mx, my)]) openings++;
      }
      if (openings === 1) deadEnds.push([cx, cy]);
    }

  return {
    size: N, solid, roomAt, rooms: spec.rooms, gates, deadEnds,
    entrance: { tx: 1, ty: ey + 1 },
    exit: { tx: N - 2, ty: xy + 1 },
  };
}

export const isSolid = (m: Maze, tx: number, ty: number): boolean =>
  tx < 0 || ty < 0 || tx >= m.size || ty >= m.size || m.solid[ty * m.size + tx] === 1;

/** Tiles reachable from (sx,sy); `blocked` marks extra impassable tiles (closed gates). */
export function reachable(m: Maze, sx: number, sy: number, blocked: Set<string> = new Set()): Set<string> {
  const seen = new Set<string>();
  const q: Array<[number, number]> = [[sx, sy]];
  seen.add(`${sx},${sy}`);
  while (q.length) {
    const [x, y] = q.shift()!;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, ny = y + dy, k = `${nx},${ny}`;
      if (seen.has(k) || isSolid(m, nx, ny) || blocked.has(k)) continue;
      seen.add(k);
      q.push([nx, ny]);
    }
  }
  return seen;
}

/** Shortest tile path between two floor tiles (BFS), or [] if none. */
export function tilePath(m: Maze, from: [number, number], to: [number, number], blocked: Set<string> = new Set()): Array<[number, number]> {
  const prev = new Map<string, string>();
  const start = `${from[0]},${from[1]}`, goal = `${to[0]},${to[1]}`;
  const q: Array<[number, number]> = [from];
  prev.set(start, '');
  while (q.length) {
    const [x, y] = q.shift()!;
    if (`${x},${y}` === goal) break;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, ny = y + dy, k = `${nx},${ny}`;
      if (prev.has(k) || isSolid(m, nx, ny) || blocked.has(k)) continue;
      prev.set(k, `${x},${y}`);
      q.push([nx, ny]);
    }
  }
  if (!prev.has(goal)) return [];
  const path: Array<[number, number]> = [];
  for (let k = goal; k; k = prev.get(k)!) {
    const [x, y] = k.split(',').map(Number);
    path.unshift([x, y]);
  }
  return path;
}

/** Nearest floor tile to (tx,ty), optionally outside the given rooms. */
export function nearestFloor(m: Maze, tx: number, ty: number, avoidRooms: string[] = []): [number, number] {
  const ok = (x: number, y: number) => !isSolid(m, x, y) && !avoidRooms.includes(m.roomAt[y * m.size + x]);
  if (ok(tx, ty)) return [tx, ty];
  for (let r = 1; r < m.size; r++) {
    for (let dy = -r; dy <= r; dy++)
      for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        if (ok(tx + dx, ty + dy)) return [tx + dx, ty + dy];
      }
  }
  return [m.entrance.tx + 1, m.entrance.ty];
}

/** Tile bounds of a room. */
export function roomBounds(r: MazeRoom): { x0: number; y0: number; x1: number; y1: number } {
  return { x0: cellTile(r.x), y0: cellTile(r.y), x1: cellTile(r.x + r.w - 1) + 2, y1: cellTile(r.y + r.h - 1) + 2 };
}

/** Puzzles placed in a maze zone (tile coordinates unless noted). */
export interface DungeonPuzzles {
  /** NPC positions inside the maze (by NPC id) */
  npcTiles?: Record<string, [number, number]>;
  /** where the zone's secret wall stands (a cracked wall to strike) */
  secretTile?: [number, number] | 'deadEnd';
  /** hit a lever → its gate opens for good */
  levers?: Array<{ id: string; gate: string; tile: [number, number] }>;
  /** push both blocks onto the plates → gate opens; the rune resets the blocks */
  plates?: { room: string; gate: string; plates: Array<[number, number]>; blocks: Array<[number, number]>; reset: [number, number] };
  /** the tablet plays a melody on the crystals; strike them in that order */
  song?: { room: string; gate: string; crystals: Array<[number, number]>; tablet: [number, number]; melody: number[] };
  /** a locked door and its key (key placed in the farthest dead end) */
  keyDoor?: { gate: string };
  /** spike strips across the corridor along the way to `spikesTo` */
  spikes?: { count: number; from: [number, number]; to: [number, number] };
  /** a chest with legendary loot inside this room */
  treasureRoom?: string;
}

/**
 * The farthest dead ends from (tx,ty) by walking distance — the key, the
 * secret wall and treasure chests go there (exploring pays off).
 */
export function deadEndsByDistance(m: Maze, from: [number, number]): Array<[number, number]> {
  const dist = new Map<string, number>();
  const q: Array<[number, number]> = [from];
  dist.set(`${from[0]},${from[1]}`, 0);
  while (q.length) {
    const [x, y] = q.shift()!;
    const d = dist.get(`${x},${y}`)!;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, ny = y + dy, k = `${nx},${ny}`;
      if (dist.has(k) || isSolid(m, nx, ny)) continue;
      dist.set(k, d + 1);
      q.push([nx, ny]);
    }
  }
  return m.deadEnds
    .map(([cx, cy]) => ({ c: [cx, cy] as [number, number], d: dist.get(`${cellCenter(cx)},${cellCenter(cy)}`) ?? -1 }))
    .filter(e => e.d >= 0)
    .sort((a, b) => b.d - a.d)
    .map(e => e.c);
}
