/**
 * Runtime of the labyrinth zones (Verlies): bakes the maze walls into one
 * canvas texture (3/4 view: dark wall tops, brick front faces, contact
 * shadows on the floor), adds merged wall colliders, the gates and the
 * puzzles — lever, pressure plates with push blocks, song crystals, a locked
 * door with its key, spike traps — and keeps their state in the host's
 * openedSecrets (`gate:<zone>:<id>`, `key:<zone>`).
 *
 * The layout itself is pure logic in Dungeon.ts (unit-tested); this class
 * only turns it into game objects and runs the puzzles.
 */
import * as Phaser from 'phaser';
import { TILE_SIZE, DRESSING } from './constants';
import type { ZoneId } from './constants';
import {
  buildMaze, isSolid, roomBounds, deadEndsByDistance, tilePath, nearestFloor, reachable,
  cellTile, cellCenter, tileToCell,
  type Maze, type MazeGate, type MazeSpec, type DungeonPuzzles,
} from './Dungeon';
import { SoundSystem } from './SoundSystem';
import type { AtmosphereSystem } from './AtmosphereSystem';
import type { Direction } from './Player';

import type { DungeonBeatId } from './StoryScript';

export interface DungeonHost {
  scene: Phaser.Scene;
  /** walls and gates (player + enemies collide) */
  obstacles: Phaser.Physics.Arcade.StaticGroup;
  /** puzzle objects: the player collides, the sword strikes them */
  solids: Phaser.Physics.Arcade.StaticGroup;
  decorGroup: Phaser.GameObjects.Group;
  atmosphere: AtmosphereSystem;
  isDone(key: string): boolean;
  markDone(key: string): void;
  notify(text: string): void;
  /** one-time Kael line; false if it was shown before (or can't show now) */
  beat(id: DungeonBeatId): boolean;
  hurtPlayer(x: number, y: number): void;
  /** a gate far away opened: let the camera glance at it */
  showGate(x: number, y: number): void;
}

export interface HeroState { x: number; y: number; facing: Direction; dodging: boolean; time: number }

/** What the host needs to place the rest of the zone. */
export interface DungeonLayout {
  maze: Maze;
  /** walls, gates, puzzle rooms, spike strips: no random props / nodes there */
  protectedTiles: Set<string>;
  /** dead ends left for treasure chests (key and secret took theirs) */
  chestSpots: Array<[number, number]>;
  /** where the secret wall stands ('deadEnd' resolved), or null */
  secretTile: [number, number] | null;
  /** legendary chest in the treasure room */
  legendChest: [number, number] | null;
  /** rooms the player must not be snapped into (closed gates) */
  lockedRooms: string[];
}

const T = TILE_SIZE;
const CRYSTAL_COLORS = [0x93c5fd, 0x86efac, 0xfde68a, 0xf0abfc];
const SPIKE_PERIOD = 2600;
const SPIKE_DOWN = 1500;   // safe
const SPIKE_WARN = 1900;   // telegraph until this, then up until the period ends
const PUSH_HOLD_MS = 200;

interface GateObj { gate: MazeGate; img: Phaser.GameObjects.Image | null; blocker: Phaser.Physics.Arcade.Image | null; open: boolean }
interface BlockObj { img: Phaser.GameObjects.Image; blocker: Phaser.Physics.Arcade.Image; tx: number; ty: number; start: [number, number]; moving: boolean }
interface PlateObj { tx: number; ty: number; img: Phaser.GameObjects.Image; glow: Phaser.GameObjects.Image | null; pressed: boolean }
interface CrystalObj { img: Phaser.Physics.Arcade.Image; halo: Phaser.GameObjects.Image | null; idx: number; lastSwing: number }
interface SpikeStrip { tiles: Array<[number, number]>; imgs: Phaser.GameObjects.Image[]; offset: number; state: 'down' | 'warn' | 'up' }

export class DungeonRuntime {
  private zone: ZoneId | null = null;
  private maze: Maze | null = null;
  private pz: DungeonPuzzles = {};
  private wallKey = '';
  private objects: Phaser.GameObjects.GameObject[] = [];
  private gates = new Map<string, GateObj>();
  private levers: Array<{ id: string; gate: string; img: Phaser.Physics.Arcade.Image; lastSwing: number }> = [];
  private blocks: BlockObj[] = [];
  private plates: PlateObj[] = [];
  private rune: { tx: number; ty: number; armed: boolean } | null = null;
  private crystals: CrystalObj[] = [];
  private tablet: { img: Phaser.Physics.Arcade.Image; lastSwing: number } | null = null;
  private songInput: number[] = [];
  private songBusyUntil = 0;
  private key: { img: Phaser.GameObjects.Image; glint: Phaser.GameObjects.Image | null; x: number; y: number } | null = null;
  private spikes: SpikeStrip[] = [];
  private push: { block: BlockObj; dx: number; dy: number; held: number } | null = null;
  private lockedNoticeAt = 0;
  private lastTime = 0;
  private songRetryHinted = false;

  constructor(private host: DungeonHost) {}

  get active(): boolean { return this.maze !== null; }
  get layout(): Maze | null { return this.maze; }

  private doneKey(kind: 'gate' | 'key', id = ''): string {
    return kind === 'gate' ? `gate:${this.zone}:${id}` : `key:${this.zone}`;
  }

  // ─── Build ────────────────────────────────────────────────────────────────

  build(zone: ZoneId, spec: MazeSpec, puzzles: DungeonPuzzles | undefined): DungeonLayout {
    this.clear();
    this.zone = zone;
    this.pz = puzzles ?? {};
    const maze = buildMaze(spec);
    this.maze = maze;
    const interior = zone === 'dungeon_interior';

    const protectedTiles = new Set<string>();
    for (let ty = 0; ty < maze.size; ty++)
      for (let tx = 0; tx < maze.size; tx++)
        if (maze.solid[ty * maze.size + tx]) protectedTiles.add(`${tx},${ty}`);
    for (const g of maze.gates)
      for (const [x, y] of g.tiles)
        for (let d = -1; d <= 1; d++) {
          protectedTiles.add(g.orientation === 'h' ? `${x},${y + d}` : `${x + d},${y}`);
        }
    // puzzle rooms stay clear of random props (the blocks need room)
    for (const r of maze.rooms) {
      if (r.id === 'hall') continue;
      const b = roomBounds(r);
      for (let y = b.y0; y <= b.y1; y++) for (let x = b.x0; x <= b.x1; x++) protectedTiles.add(`${x},${y}`);
    }

    this.bakeWalls(maze, interior);
    this.addWallBlockers(maze);
    this.addTorches(maze, interior, spec.seed);
    for (const g of maze.gates) this.addGate(g);
    this.addHallBraziers(maze, protectedTiles);

    // dead ends: farthest first from the entrance hall
    const ends = deadEndsByDistance(maze, [maze.entrance.tx + 3, maze.entrance.ty]);
    const take = (): [number, number] | null => {
      const c = ends.shift();
      return c ? [cellCenter(c[0]), cellCenter(c[1])] : null;
    };

    if (this.pz.keyDoor && !this.isGateOpen(this.pz.keyDoor.gate)) {
      const spot = take();
      if (spot && !this.host.isDone(this.doneKey('key'))) this.addKey(spot[0], spot[1]);
    } else if (this.pz.keyDoor) take();

    let secretTile: [number, number] | null = null;
    if (this.pz.secretTile === 'deadEnd') {
      const c = ends.shift();
      if (c) secretTile = this.farWallOf(maze, c[0], c[1]);
    } else if (this.pz.secretTile) secretTile = this.pz.secretTile;

    for (const l of this.pz.levers ?? []) this.addLever(l.id, l.gate, l.tile);
    if (this.pz.plates) this.addPlates();
    if (this.pz.song) this.addSong();
    if (this.pz.spikes) {
      for (const strip of this.planSpikes(maze)) {
        for (const [x, y] of strip) protectedTiles.add(`${x},${y}`);
        this.addSpikeStrip(strip);
      }
    }

    let legendChest: [number, number] | null = null;
    if (this.pz.treasureRoom) {
      const r = maze.rooms.find(rr => rr.id === this.pz.treasureRoom);
      if (r) {
        const b = roomBounds(r);
        legendChest = [Math.floor((b.x0 + b.x1) / 2) - 2, Math.floor((b.y0 + b.y1) / 2) - 1];
      }
    }

    const chestSpots: Array<[number, number]> = [];
    for (let s = take(); s; s = take()) chestSpots.push(s);

    const lockedRooms = maze.rooms
      .filter(r => r.doors.length === 0 || r.doors.every(d => d.gate && !this.isGateOpen(d.gate)))
      .map(r => r.id);

    return { maze, protectedTiles, chestSpots, secretTile, legendChest, lockedRooms };
  }

  clear(): void {
    for (const o of this.objects) if (o.active) o.destroy();
    this.objects = [];
    if (this.wallKey && this.host.scene.textures.exists(this.wallKey)) this.host.scene.textures.remove(this.wallKey);
    this.wallKey = '';
    this.gates.clear();
    this.levers = [];
    this.blocks = [];
    this.plates = [];
    this.rune = null;
    this.crystals = [];
    this.tablet = null;
    this.songInput = [];
    this.key = null;
    this.spikes = [];
    this.push = null;
    this.maze = null;
    this.zone = null;
    this.flow = null;
    this.flowFromTile = -1;
  }

  private track<O extends Phaser.GameObjects.GameObject>(o: O): O {
    this.objects.push(o);
    return o;
  }

  private ensureBlocker(): void {
    const s = this.host.scene;
    if (s.textures.exists('_blocker')) return;
    const g = s.add.graphics();
    g.fillStyle(0xffffff, 0); g.fillRect(0, 0, 2, 2);
    g.generateTexture('_blocker', 2, 2); g.destroy();
  }

  /** Invisible static collider (sized before refreshBody — see CLAUDE.md). */
  private blocker(group: Phaser.Physics.Arcade.StaticGroup, x: number, y: number, w: number, h: number): Phaser.Physics.Arcade.Image {
    this.ensureBlocker();
    const b = group.create(x, y, '_blocker') as Phaser.Physics.Arcade.Image;
    b.setDisplaySize(w, h).setVisible(false);
    b.refreshBody();
    return b;
  }

  // ─── Walls ────────────────────────────────────────────────────────────────

  private bakeWalls(m: Maze, interior: boolean): void {
    const s = this.host.scene;
    const N = m.size, W = N * T;
    this.wallKey = `maze-walls-${this.zone}`;
    if (s.textures.exists(this.wallKey)) s.textures.remove(this.wallKey);
    const tex = s.textures.createCanvas(this.wallKey, W, W);
    if (!tex) return;
    const ctx = tex.getContext();
    const solid = (x: number, y: number) => isSolid(m, x, y);
    const rnd = (x: number, y: number, k = 0) => {
      const v = Math.sin(x * 127.1 + y * 311.7 + k * 74.7) * 43758.5453;
      return v - Math.floor(v);
    };

    // 1) wall tops: the painted dungeon stone, darkened
    const all = new Path2D();
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (solid(x, y)) all.rect(x * T, y * T, T, T);
    ctx.save();
    ctx.clip(all);
    const src = s.textures.exists('ground-dungeon') ? s.textures.get('ground-dungeon').getSourceImage() as CanvasImageSource : null;
    if (src) {
      ctx.save();
      ctx.scale(0.5, 0.5);
      const pat = ctx.createPattern(src, 'repeat');
      if (pat) { ctx.fillStyle = pat; ctx.fillRect(0, 0, W * 2, W * 2); }
      ctx.restore();
      ctx.fillStyle = interior ? 'rgba(22,15,36,0.74)' : 'rgba(20,18,26,0.7)';
    } else {
      ctx.fillStyle = interior ? '#2a2238' : '#2b2a32';
    }
    ctx.fillRect(0, 0, W, W);
    // the deep rock beyond the corridors fades into darkness
    for (let y = 0; y < N; y++)
      for (let x = 0; x < N; x++) {
        if (!solid(x, y)) continue;
        let near = 9;
        for (let dy = -2; dy <= 2; dy++)
          for (let dx = -2; dx <= 2; dx++)
            if (!solid(x + dx, y + dy) && x + dx >= 0 && y + dy >= 0 && x + dx < N && y + dy < N)
              near = Math.min(near, Math.max(Math.abs(dx), Math.abs(dy)));
        if (near >= 2) {
          ctx.fillStyle = near >= 3 ? 'rgba(6,5,10,0.86)' : 'rgba(8,7,12,0.55)';
          ctx.fillRect(x * T, y * T, T, T);
        }
      }
    ctx.restore();

    // 2) lit rims where a wall top meets the floor
    const rim = interior ? 'rgba(170,150,210,0.5)' : 'rgba(180,176,196,0.48)';
    ctx.fillStyle = rim;
    for (let y = 0; y < N; y++)
      for (let x = 0; x < N; x++) {
        if (!solid(x, y)) continue;
        if (!solid(x, y - 1) && y > 0) ctx.fillRect(x * T, y * T, T, 2);
        if (!solid(x - 1, y) && x > 0) ctx.fillRect(x * T, y * T, 2, T);
        if (!solid(x + 1, y) && x < N - 1) ctx.fillRect(x * T + T - 2, y * T, 2, T);
      }

    // 3) brick front faces where the floor lies south of a wall
    const FH = 20;
    const brick = interior ? [62, 52, 82] : [66, 62, 76];
    for (let y = 0; y < N - 1; y++)
      for (let x = 0; x < N; x++) {
        if (!solid(x, y) || solid(x, y + 1)) continue;
        const fx = x * T, fy = y * T + T - FH;
        ctx.fillStyle = interior ? '#1d1726' : '#1f1d25';
        ctx.fillRect(fx, fy, T, FH);
        for (let row = 0; row < 2; row++) {
          const by = fy + 1 + row * 10;
          const off = (row + x) % 2 ? 8 : 0;
          for (let bx = -off; bx < T; bx += 16) {
            const l = 0.82 + rnd(x * 4 + bx, y * 2 + row) * 0.36;
            ctx.fillStyle = `rgb(${Math.round(brick[0] * l)},${Math.round(brick[1] * l)},${Math.round(brick[2] * l)})`;
            const x0 = Math.max(fx, fx + bx + 1), x1 = Math.min(fx + T, fx + bx + 15);
            if (x1 > x0) ctx.fillRect(x0, by, x1 - x0, 8);
          }
        }
        ctx.fillStyle = 'rgba(255,255,255,0.16)';
        ctx.fillRect(fx, fy, T, 1);
        const g = ctx.createLinearGradient(0, fy, 0, fy + FH);
        g.addColorStop(0, 'rgba(0,0,0,0)');
        g.addColorStop(1, 'rgba(0,0,0,0.42)');
        ctx.fillStyle = g;
        ctx.fillRect(fx, fy, T, FH);
        // moss / cracks now and then
        if (rnd(x, y, 3) < 0.18) {
          ctx.fillStyle = interior ? 'rgba(120,90,170,0.35)' : 'rgba(92,120,72,0.4)';
          ctx.fillRect(fx + rnd(x, y, 4) * 20, fy + FH - 5, 6 + rnd(x, y, 5) * 8, 5);
        }
      }

    // 4) contact shadows on the floor along the walls
    for (let y = 0; y < N; y++)
      for (let x = 0; x < N; x++) {
        if (solid(x, y)) continue;
        if (solid(x, y - 1)) {
          const g = ctx.createLinearGradient(0, y * T, 0, y * T + 16);
          g.addColorStop(0, 'rgba(0,0,0,0.5)'); g.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.fillStyle = g; ctx.fillRect(x * T, y * T, T, 16);
        }
        if (solid(x - 1, y)) {
          const g = ctx.createLinearGradient(x * T, 0, x * T + 10, 0);
          g.addColorStop(0, 'rgba(0,0,0,0.34)'); g.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.fillStyle = g; ctx.fillRect(x * T, y * T, 10, T);
        }
        if (solid(x + 1, y)) {
          const g = ctx.createLinearGradient(x * T + T, 0, x * T + T - 10, 0);
          g.addColorStop(0, 'rgba(0,0,0,0.34)'); g.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.fillStyle = g; ctx.fillRect(x * T + T - 10, y * T, 10, T);
        }
      }
    tex.refresh();
    // above floor decals, below everything standing in the world
    this.track(s.add.image(0, 0, this.wallKey).setOrigin(0, 0).setDepth(0.45));
  }

  /** Solid tiles merged into rectangles: a few hundred bodies, not 1500. */
  private addWallBlockers(m: Maze): void {
    const N = m.size;
    const used = new Uint8Array(N * N);
    const free = (x: number, y: number) => m.solid[y * N + x] === 1 && !used[y * N + x];
    for (let y = 0; y < N; y++)
      for (let x = 0; x < N; x++) {
        if (!free(x, y)) continue;
        let w = 1;
        while (x + w < N && free(x + w, y)) w++;
        let h = 1;
        outer: while (y + h < N) {
          for (let k = 0; k < w; k++) if (!free(x + k, y + h)) break outer;
          h++;
        }
        for (let yy = y; yy < y + h; yy++) for (let xx = x; xx < x + w; xx++) used[yy * N + xx] = 1;
        const b = this.blocker(this.host.obstacles, x * T + (w * T) / 2, y * T + (h * T) / 2, w * T, h * T);
        b.setData('mazeWall', true);
        this.track(b);
      }
  }

  /** Wall torches on front faces (rooms get more), with flickering light. */
  private addTorches(m: Maze, interior: boolean, seed: string): void {
    const s = this.host.scene;
    let h = 0;
    for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) >>> 0;
    const rnd = () => { h = (h * 1664525 + 1013904223) >>> 0; return h / 4294967296; };
    const spots: Array<[number, number]> = [];
    for (let y = 1; y < m.size - 1; y++)
      for (let x = 1; x < m.size - 1; x++) {
        if (!isSolid(m, x, y) || isSolid(m, x, y + 1)) continue;
        const inRoom = m.roomAt[(y + 1) * m.size + x] !== '';
        if (rnd() < (inRoom ? 0.16 : 0.035)) spots.push([x, y]);
      }
    const color = interior ? 0xb48cff : 0xff9a3c;
    let last: [number, number] = [-9, -9];
    for (const [x, y] of spots.slice(0, 26)) {
      if (Math.abs(x - last[0]) < 3 && y === last[1]) continue;
      last = [x, y];
      const px = x * T + T / 2, py = y * T + T - 14;
      const bracket = s.add.rectangle(px, py + 4, 4, 9, 0x2a2420).setDepth(py + 2);
      this.track(bracket);
      if (s.textures.exists('particle-soft')) {
        const flame = s.add.image(px, py - 3, 'particle-soft')
          .setTint(color).setBlendMode(Phaser.BlendModes.ADD).setScale(0.55, 0.75).setDepth(py + 3);
        s.tweens.add({ targets: flame, scaleY: { from: 0.62, to: 0.86 }, alpha: { from: 0.75, to: 1 }, duration: 140 + rnd() * 120, yoyo: true, repeat: -1 });
        flame.once(Phaser.GameObjects.Events.DESTROY, () => s.tweens.killTweensOf(flame));
        this.track(flame);
      }
      this.host.atmosphere.addLightHalo(px, py + 10, 78, color, 0.5);
    }
  }

  /** Two braziers light the entrance hall (blocking props by the back wall). */
  private addHallBraziers(m: Maze, protectedTiles: Set<string>): void {
    const s = this.host.scene;
    const key = 'decor-brazier';
    const spec = DRESSING[key];
    const hall = m.rooms.find(r => r.id === 'hall');
    if (!hall || !spec || !s.textures.exists(key)) return;
    const b = roomBounds(hall);
    for (const tx of [b.x0 + 1, b.x1 - 1]) {
      const ty = b.y0 + 1;
      const x = tx * T + T / 2, y = ty * T + T - 4;
      const img = s.add.image(x, y, key).setOrigin(0.5, 0.92);
      img.setScale(spec.width / img.width).setDepth(y);
      this.track(img);
      if (spec.block) this.track(this.blocker(this.host.obstacles, x, y - spec.block[1] / 2, spec.block[0], spec.block[1]));
      this.host.atmosphere.addLightHalo(x, y - 30, 80, 0xff9a3c, 0.55);
      protectedTiles.add(`${tx},${ty}`);
    }
  }

  /** The wall tile behind a dead end (opposite its only opening). */
  private farWallOf(m: Maze, cx: number, cy: number): [number, number] {
    const mid = (c: number) => cellCenter(c);
    const sides: Array<{ dx: number; dy: number; wall: [number, number] }> = [
      { dx: 1, dy: 0, wall: [cellTile(cx) + 3, mid(cy)] },
      { dx: -1, dy: 0, wall: [cellTile(cx) - 1, mid(cy)] },
      { dx: 0, dy: 1, wall: [mid(cx), cellTile(cy) + 3] },
      { dx: 0, dy: -1, wall: [mid(cx), cellTile(cy) - 1] },
    ];
    const open = sides.find(sd => !isSolid(m, sd.wall[0], sd.wall[1]));
    const back = open ? sides.find(sd => sd.dx === -open.dx && sd.dy === -open.dy) : undefined;
    // north walls read best (the cracked face looks at the camera)
    const north = sides[3];
    const pick = back && back.dy === 0 && isSolid(m, north.wall[0], north.wall[1]) ? north : back ?? north;
    return pick.wall;
  }

  // ─── Gates ────────────────────────────────────────────────────────────────

  isGateOpen(id: string): boolean {
    return this.host.isDone(this.doneKey('gate', id));
  }

  private ensureGateTextures(): void {
    const s = this.host.scene;
    if (!s.textures.exists('pz-portcullis')) {
      // 96×64 at 2x: iron bars, two cross beams, spiked tips
      const g = s.add.graphics();
      const W = 192, H = 128;
      g.fillStyle(0x000000, 0.35); g.fillRect(0, 0, W, H);
      for (let x = 10; x < W; x += 22) {
        g.fillStyle(0x2c2a31, 1); g.fillRect(x, 0, 9, H - 10);
        g.fillStyle(0x8e8a99, 1); g.fillRect(x + 1, 0, 3, H - 10);
        g.fillStyle(0x45424d, 1); g.fillTriangle(x - 2, H - 10, x + 11, H - 10, x + 4.5, H);
      }
      for (const y of [26, 74]) {
        g.fillStyle(0x24222a, 1); g.fillRect(0, y, W, 12);
        g.fillStyle(0x7a7684, 1); g.fillRect(0, y, W, 3);
        for (let x = 12; x < W; x += 22) { g.fillStyle(0xb8b2c4, 1); g.fillCircle(x + 3, y + 6, 2.5); }
      }
      g.generateTexture('pz-portcullis', W, H); g.destroy();
    }
    if (!s.textures.exists('pz-grate')) {
      // a portcullis in a vertical wall line, seen from above: a rail of bar tips
      const g = s.add.graphics();
      const W = 40, H = 232;
      g.fillStyle(0x1f1d24, 1); g.fillRect(12, 0, 16, H);
      g.fillStyle(0x6f6b7a, 1); g.fillRect(13, 0, 4, H);
      for (let y = 8; y < H - 8; y += 20) {
        g.fillStyle(0x34313b, 1); g.fillRect(4, y, 32, 8);
        g.fillStyle(0x9b97a6, 1); g.fillRect(4, y, 32, 2);
      }
      g.generateTexture('pz-grate', W, H); g.destroy();
    }
  }

  private addGate(gate: MazeGate): void {
    const open = this.isGateOpen(gate.id);
    const obj: GateObj = { gate, img: null, blocker: null, open };
    this.gates.set(gate.id, obj);
    if (open) return;
    const s = this.host.scene;
    this.ensureGateTextures();
    const isDoor = this.pz.keyDoor?.gate === gate.id;
    if (gate.orientation === 'h') {
      const x = gate.tx * T + T / 2, y = (gate.ty + 1) * T;
      const key = isDoor && s.textures.exists('pz-door') ? 'pz-door' : 'pz-portcullis';
      const img = s.add.image(x, y, key).setOrigin(0.5, 1);
      if (key === 'pz-door') img.setDisplaySize(3 * T + 8, 3 * T + 14);
      else img.setDisplaySize(3 * T, 64);
      img.setDepth(y);
      obj.img = this.track(img);
      obj.blocker = this.track(this.blocker(this.host.obstacles, x, gate.ty * T + T / 2, 3 * T, T));
    } else {
      const x = gate.tx * T + T / 2, y = (gate.ty + 2) * T;
      const img = s.add.image(x, y, 'pz-grate').setOrigin(0.5, 1).setDisplaySize(20, 3 * T + 20).setDepth(y);
      obj.img = this.track(img);
      obj.blocker = this.track(this.blocker(this.host.obstacles, x, gate.ty * T + T / 2, T, 3 * T));
    }
  }

  private openGate(id: string, glance: boolean): void {
    const g = this.gates.get(id);
    if (!g || g.open) return;
    g.open = true;
    this.host.markDone(this.doneKey('gate', id));
    g.blocker?.destroy();
    g.blocker = null;
    SoundSystem.playGateOpen();
    const s = this.host.scene;
    const img = g.img;
    if (img) {
      if (g.gate.orientation === 'h' && img.texture.key === 'pz-portcullis') {
        s.tweens.add({ targets: img, y: img.y - 44, alpha: 0, duration: 1100, ease: 'Sine.easeIn', onComplete: () => img.destroy() });
      } else if (img.texture.key === 'pz-door') {
        s.tweens.add({ targets: img, scaleX: img.scaleX * 0.12, alpha: 0, duration: 700, ease: 'Sine.easeIn', onComplete: () => img.destroy() });
      } else {
        s.tweens.add({ targets: img, scaleY: img.scaleY * 0.1, alpha: 0, duration: 900, ease: 'Sine.easeIn', onComplete: () => img.destroy() });
      }
    }
    s.cameras.main.shake(260, 0.004);
    const x = g.gate.tx * T + T / 2, y = g.gate.ty * T + T / 2;
    if (glance) this.host.showGate(x, y);
  }

  // ─── Lever ────────────────────────────────────────────────────────────────

  private addLever(id: string, gate: string, [tx, ty]: [number, number]): void {
    const s = this.host.scene;
    if (!s.textures.exists('pz-lever')) return;
    const x = tx * T + T / 2, y = ty * T + T - 4;
    const img = this.host.solids.create(x, y, 'pz-lever') as Phaser.Physics.Arcade.Image;
    img.setOrigin(0.5, 0.95).setScale(0.32).setDepth(y);
    img.refreshBody();
    (img.body as Phaser.Physics.Arcade.StaticBody).setSize(22, 16).setOffset(img.displayWidth / 2 - 11, img.displayHeight - 16);
    img.setData('puzzle', 'lever');
    img.setData('id', id);
    if (this.isGateOpen(gate)) img.setFlipX(true);
    else if (s.textures.exists('particle-soft')) {
      const glint = s.add.image(x, y - 26, 'particle-soft').setTint(0xfde68a).setBlendMode(Phaser.BlendModes.ADD).setDepth(y + 1);
      s.tweens.add({ targets: glint, alpha: { from: 0.2, to: 0.85 }, scale: { from: 0.7, to: 1.2 }, yoyo: true, repeat: -1, duration: 800 });
      glint.once(Phaser.GameObjects.Events.DESTROY, () => s.tweens.killTweensOf(glint));
      img.setData('glint', glint);
      this.track(glint);
    }
    this.levers.push({ id, gate, img: this.track(img), lastSwing: -1 });
  }

  // ─── Pressure plates + push blocks ───────────────────────────────────────

  private addPlates(): void {
    const s = this.host.scene;
    const cfg = this.pz.plates!;
    const solved = this.isGateOpen(cfg.gate);
    for (const [tx, ty] of cfg.plates) {
      const x = tx * T + T / 2, y = ty * T + T / 2;
      const img = s.add.image(x, y + 2, 'pz-plate').setDisplaySize(38, 27).setDepth(0.6);
      const glow = s.textures.exists('light-halo')
        ? s.add.image(x, y, 'light-halo').setTint(0xfbbf24).setBlendMode(Phaser.BlendModes.ADD).setDisplaySize(58, 40).setAlpha(0).setDepth(0.62)
        : null;
      this.track(img); if (glow) this.track(glow);
      this.plates.push({ tx, ty, img, glow, pressed: false });
    }
    cfg.blocks.forEach((start, i) => {
      const [tx, ty] = solved ? cfg.plates[i] : start;
      const x = tx * T + T / 2, y = ty * T + T / 2;
      const img = s.add.image(x, y + 14, 'pz-block').setOrigin(0.5, 0.86).setDisplaySize(40, 35).setDepth(y + 14);
      const blocker = this.blocker(this.host.solids, x, y, T, T);
      this.track(img); this.track(blocker);
      this.blocks.push({ img, blocker, tx, ty, start, moving: false });
    });
    if (!solved) {
      const [rx, ry] = cfg.reset;
      const x = rx * T + T / 2, y = ry * T + T / 2;
      const rune = s.add.image(x, y + 2, 'pz-plate').setDisplaySize(30, 22).setTint(0x7dd3fc).setAlpha(0.9).setDepth(0.6);
      this.track(rune);
      if (s.textures.exists('light-halo')) {
        const halo = s.add.image(x, y, 'light-halo').setTint(0x38bdf8).setBlendMode(Phaser.BlendModes.ADD).setDisplaySize(54, 36).setDepth(0.61);
        s.tweens.add({ targets: halo, alpha: { from: 0.25, to: 0.7 }, yoyo: true, repeat: -1, duration: 1100 });
        halo.once(Phaser.GameObjects.Events.DESTROY, () => s.tweens.killTweensOf(halo));
        this.track(halo);
      }
      const label = s.add.text(x, y - 22, '↺ Blöcke zurück', {
        fontFamily: 'ui-sans-serif, system-ui, sans-serif', fontSize: '9px', color: '#bae6fd',
        backgroundColor: 'rgba(12,20,32,0.75)', padding: { left: 4, right: 4, top: 1, bottom: 1 }, resolution: 2,
      }).setOrigin(0.5).setDepth(y + 40);
      this.track(label);
      this.rune = { tx: rx, ty: ry, armed: true };
    }
    this.refreshPlates(false);
  }

  private blockAt(tx: number, ty: number): BlockObj | undefined {
    return this.blocks.find(b => b.tx === tx && b.ty === ty);
  }

  private gateTile(tx: number, ty: number): boolean {
    for (const g of this.gates.values()) if (g.gate.tiles.some(([x, y]) => x === tx && y === ty)) return true;
    return false;
  }

  private canPushTo(tx: number, ty: number): boolean {
    const m = this.maze!;
    const room = this.pz.plates!.room;
    return !isSolid(m, tx, ty) && m.roomAt[ty * m.size + tx] === room && !this.blockAt(tx, ty) && !this.gateTile(tx, ty);
  }

  private pushBlock(b: BlockObj, dx: number, dy: number): void {
    const nx = b.tx + dx, ny = b.ty + dy;
    if (!this.canPushTo(nx, ny)) return;
    b.tx = nx; b.ty = ny; b.moving = true;
    const x = nx * T + T / 2, y = ny * T + T / 2;
    SoundSystem.playBlockPush();
    this.host.scene.tweens.add({
      targets: b.img, x, y: y + 14, duration: 190, ease: 'Sine.easeOut',
      onComplete: () => {
        b.img.setDepth(y + 14);
        b.blocker.setPosition(x, y);
        b.blocker.refreshBody();
        b.moving = false;
        this.refreshPlates(true);
      },
    });
  }

  private refreshPlates(fx: boolean): void {
    const cfg = this.pz.plates;
    if (!cfg) return;
    let all = true;
    for (const p of this.plates) {
      const on = !!this.blockAt(p.tx, p.ty);
      if (on && !p.pressed && fx) SoundSystem.playPlateClick();
      p.pressed = on;
      p.img.setTint(on ? 0xfde68a : 0xffffff);
      p.glow?.setAlpha(on ? 0.75 : 0);
      if (!on) all = false;
    }
    if (all && !this.isGateOpen(cfg.gate)) {
      this.host.scene.time.delayedCall(350, () => this.openGate(cfg.gate, true));
      this.host.notify('Die Platten sind gedrückt — ein Gitter hebt sich!');
    }
  }

  private resetBlocks(): void {
    let moved = false;
    for (const b of this.blocks) {
      if (b.tx === b.start[0] && b.ty === b.start[1]) continue;
      moved = true;
      b.tx = b.start[0]; b.ty = b.start[1];
      const x = b.tx * T + T / 2, y = b.ty * T + T / 2;
      b.img.setPosition(x, y + 14).setDepth(y + 14).setAlpha(0);
      this.host.scene.tweens.add({ targets: b.img, alpha: 1, duration: 300 });
      b.blocker.setPosition(x, y);
      b.blocker.refreshBody();
    }
    if (moved) {
      SoundSystem.playLever();
      this.host.notify('Die Blöcke stehen wieder am Anfang.');
      this.refreshPlates(false);
    }
  }

  // ─── Song crystals ───────────────────────────────────────────────────────

  private addSong(): void {
    const cfg = this.pz.song!;
    cfg.crystals.forEach(([tx, ty], idx) => {
      const x = tx * T + T / 2, y = ty * T + T - 4;
      const img = this.host.solids.create(x, y, 'pz-crystal') as Phaser.Physics.Arcade.Image;
      img.setOrigin(0.5, 0.95).setScale(0.36).setDepth(y).setTint(CRYSTAL_COLORS[idx]);
      img.refreshBody();
      (img.body as Phaser.Physics.Arcade.StaticBody).setSize(30, 18).setOffset(img.displayWidth / 2 - 15, img.displayHeight - 18);
      img.setData('puzzle', 'crystal');
      img.setData('idx', idx);
      const halo = this.host.atmosphere.addLightHalo(x, y - 22, 64, CRYSTAL_COLORS[idx], 0.25);
      this.crystals.push({ img: this.track(img), halo, idx, lastSwing: -1 });
    });
    const [tx, ty] = cfg.tablet;
    const x = tx * T + T / 2, y = ty * T + T - 2;
    const img = this.host.solids.create(x, y, 'pz-tablet') as Phaser.Physics.Arcade.Image;
    img.setOrigin(0.5, 0.95).setScale(0.36).setDepth(y);
    img.refreshBody();
    (img.body as Phaser.Physics.Arcade.StaticBody).setSize(40, 18).setOffset(img.displayWidth / 2 - 20, img.displayHeight - 18);
    img.setData('puzzle', 'tablet');
    this.tablet = { img: this.track(img), lastSwing: -1 };
  }

  private lightCrystal(c: CrystalObj, color = CRYSTAL_COLORS[c.idx]): void {
    const s = this.host.scene;
    SoundSystem.playCrystalNote(c.idx);
    s.tweens.killTweensOf(c.img);
    c.img.setScale(0.36);
    s.tweens.add({ targets: c.img, scale: 0.4, duration: 110, yoyo: true });
    if (c.halo) {
      s.tweens.killTweensOf(c.halo);
      c.halo.setAlpha(0.95).setTint(color);
      s.tweens.add({ targets: c.halo, alpha: 0.25, duration: 700, delay: 150 });
    }
    if (s.textures.exists('particle-soft')) {
      for (let i = 0; i < 6; i++) {
        const p = s.add.image(c.img.x, c.img.y - 30, 'particle-soft').setTint(color).setBlendMode(Phaser.BlendModes.ADD).setScale(0.4).setDepth(c.img.depth + 1);
        const a = (Math.PI * 2 * i) / 6;
        s.tweens.add({ targets: p, x: p.x + Math.cos(a) * 26, y: p.y + Math.sin(a) * 20 - 10, alpha: 0, duration: 520, onComplete: () => p.destroy() });
      }
    }
  }

  /** The tablet sings the melody: the crystals light up in order. */
  private playMelody(): void {
    const cfg = this.pz.song;
    if (!cfg) return;
    const s = this.host.scene;
    const step = 620;
    this.songInput = [];
    this.songBusyUntil = this.lastTime + 400 + cfg.melody.length * step;
    cfg.melody.forEach((idx, i) => {
      s.time.delayedCall(400 + i * step, () => {
        const c = this.crystals[idx];
        if (c?.img.active) this.lightCrystal(c);
      });
    });
  }

  private strikeCrystal(c: CrystalObj): void {
    const cfg = this.pz.song!;
    this.lightCrystal(c);
    if (this.isGateOpen(cfg.gate) || this.lastTime < this.songBusyUntil) return;
    const expected = cfg.melody[this.songInput.length];
    if (c.idx !== expected) {
      this.songInput = [];
      const s = this.host.scene;
      s.time.delayedCall(160, () => {
        SoundSystem.playPuzzleWrong();
        for (const cr of this.crystals) {
          cr.img.setTint(0xef4444);
          s.time.delayedCall(420, () => cr.img.active && cr.img.setTint(CRYSTAL_COLORS[cr.idx]));
        }
      });
      if (!this.songRetryHinted) {
        this.songRetryHinted = true;
        this.host.notify('Falscher Ton. Schlag die Tafel an, um das Lied noch einmal zu hören.');
      }
      return;
    }
    this.songInput.push(c.idx);
    if (this.songInput.length === cfg.melody.length) {
      this.songInput = [];
      this.host.scene.time.delayedCall(500, () => {
        SoundSystem.playLevelUp();
        for (const cr of this.crystals) this.lightCrystal(cr, 0xffffff);
        this.openGate(cfg.gate, true);
        this.host.scene.time.delayedCall(1800, () => this.host.beat('song_solved'));
      });
    }
  }

  // ─── Key + locked door ───────────────────────────────────────────────────

  private addKey(tx: number, ty: number): void {
    const s = this.host.scene;
    if (!s.textures.exists('pz-key')) return;
    const x = tx * T + T / 2, y = ty * T + T / 2;
    const img = s.add.image(x, y, 'pz-key').setScale(0.24).setDepth(y + 10);
    s.tweens.add({ targets: img, y: y - 6, duration: 900, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    img.once(Phaser.GameObjects.Events.DESTROY, () => s.tweens.killTweensOf(img));
    let glint: Phaser.GameObjects.Image | null = null;
    if (s.textures.exists('particle-soft')) {
      glint = s.add.image(x, y, 'particle-soft').setTint(0xfde68a).setBlendMode(Phaser.BlendModes.ADD).setScale(1.3).setDepth(y + 9);
      s.tweens.add({ targets: glint, alpha: { from: 0.3, to: 0.9 }, yoyo: true, repeat: -1, duration: 700 });
      glint.once(Phaser.GameObjects.Events.DESTROY, () => s.tweens.killTweensOf(glint!));
      this.track(glint);
    }
    this.key = { img: this.track(img), glint, x, y };
  }

  // ─── Spikes ───────────────────────────────────────────────────────────────

  /** Spike strips across doorways on the way from `from` to `to`. */
  private planSpikes(m: Maze): Array<Array<[number, number]>> {
    const cfg = this.pz.spikes!;
    const closed = new Set<string>();
    for (const g of m.gates) for (const [x, y] of g.tiles) closed.add(`${x},${y}`);
    const path = tilePath(m, cfg.from, cfg.to, closed);
    const candidates: Array<{ i: number; strip: Array<[number, number]> }> = [];
    for (let i = 1; i < path.length - 1; i++) {
      const [x, y] = path[i];
      if (m.roomAt[y * m.size + x]) continue;
      const [px] = path[i - 1];
      const horizontal = px !== x;
      const onLine = horizontal ? (x - 1) % 4 === 0 : (y - 1) % 4 === 0;
      if (!onLine) continue;
      const strip: Array<[number, number]> = [];
      for (let d = 0; d < 3; d++) {
        const t: [number, number] = horizontal ? [x, cellTile(tileToCell(y)) + d] : [cellTile(tileToCell(x)) + d, y];
        if (!isSolid(m, t[0], t[1])) strip.push(t);
      }
      if (strip.length) candidates.push({ i, strip });
    }
    if (!candidates.length) return [];
    const out: Array<Array<[number, number]>> = [];
    for (let k = 0; k < cfg.count; k++) {
      const c = candidates[Math.floor(((k + 0.5) / cfg.count) * candidates.length)];
      if (c && !out.includes(c.strip)) out.push(c.strip);
    }
    return out;
  }

  private addSpikeStrip(tiles: Array<[number, number]>): void {
    const s = this.host.scene;
    const imgs: Phaser.GameObjects.Image[] = [];
    for (const [tx, ty] of tiles) {
      const x = tx * T + T / 2, y = ty * T + T / 2;
      const img = s.add.image(x, y + 6, 'pz-spikes').setOrigin(0.5, 0.7).setDisplaySize(32, 24).setDepth(y - 14);
      imgs.push(this.track(img));
    }
    const strip: SpikeStrip = { tiles, imgs, offset: this.spikes.length * 760, state: 'up' };
    this.spikes.push(strip);
    this.setSpikeState(strip, 'down');
  }

  private setSpikeState(strip: SpikeStrip, state: SpikeStrip['state']): void {
    if (strip.state === state) return;
    strip.state = state;
    for (const img of strip.imgs) {
      const sx = img.scaleX;
      if (state === 'down') img.setScale(sx, sx * 0.3).setAlpha(0.55).setTint(0x8a8494);
      else if (state === 'warn') img.setScale(sx, sx * 0.5).setAlpha(0.85).setTint(0xffc4b0);
      else img.setScale(sx, sx * 0.75).setAlpha(1).clearTint();
    }
  }

  // ─── Per frame ────────────────────────────────────────────────────────────

  /** Sword hit on a puzzle object (overlap of the attack zone with `solids`). */
  onSwordHit(obj: Phaser.GameObjects.GameObject, swingId: number): void {
    const kind = obj.getData('puzzle') as string | undefined;
    if (kind === 'lever') {
      const l = this.levers.find(lv => lv.img === obj);
      if (!l || l.lastSwing === swingId) return;
      l.lastSwing = swingId;
      SoundSystem.playLever();
      if (this.isGateOpen(l.gate)) return;
      l.img.setFlipX(true);
      (l.img.getData('glint') as Phaser.GameObjects.Image | undefined)?.destroy();
      this.host.scene.cameras.main.shake(120, 0.003);
      this.host.scene.time.delayedCall(250, () => this.openGate(l.gate, true));
      this.host.notify('Klack! Irgendwo hebt sich ein Gitter.');
    } else if (kind === 'crystal') {
      const c = this.crystals.find(cr => cr.img === obj);
      if (!c || c.lastSwing === swingId) return;
      c.lastSwing = swingId;
      this.strikeCrystal(c);
    } else if (kind === 'tablet' && this.tablet) {
      if (this.tablet.lastSwing === swingId) return;
      this.tablet.lastSwing = swingId;
      if (this.lastTime < this.songBusyUntil) return;
      SoundSystem.playLever();
      this.playMelody();
    }
  }

  update(hero: HeroState, delta: number): void {
    const m = this.maze;
    if (!m) return;
    this.lastTime = hero.time;
    const bx = hero.x, by = hero.y + 12; // body centre (feet-anchored body)
    const htx = Math.floor(bx / T), hty = Math.floor(by / T);
    const room = m.roomAt[hty * m.size + htx] ?? '';

    // room hints (one-time Kael lines)
    if (room && this.pz.plates?.room === room && !this.isGateOpen(this.pz.plates.gate)) this.host.beat('hint_plates');
    if (room && this.pz.song?.room === room && !this.isGateOpen(this.pz.song.gate)) this.host.beat('hint_song');

    // closed lever gates explain themselves when you stand at them
    for (const l of this.levers) {
      if (this.isGateOpen(l.gate)) continue;
      const g = this.gates.get(l.gate);
      if (g && Math.abs(bx - (g.gate.tx * T + 16)) < 80 && Math.abs(by - (g.gate.ty * T + 16)) < 70) this.host.beat('hint_lever_gate');
    }

    // key pickup
    if (this.key && Math.abs(bx - this.key.x) < 24 && Math.abs(by - this.key.y) < 24) {
      this.key.img.destroy();
      this.key.glint?.destroy();
      this.key = null;
      this.host.markDone(this.doneKey('key'));
      SoundSystem.playPickup();
      this.host.notify('Schlüssel gefunden! Er passt bestimmt in die verschlossene Tür.');
    }

    // locked door
    const doorId = this.pz.keyDoor?.gate;
    if (doorId && !this.isGateOpen(doorId)) {
      const g = this.gates.get(doorId)!;
      const gx = g.gate.tx * T + T / 2, gy = g.gate.ty * T + T / 2;
      if (Math.abs(bx - gx) < 56 && Math.abs(by - gy) < 44) {
        if (this.host.isDone(this.doneKey('key'))) {
          this.openGate(doorId, false);
          SoundSystem.playDoorUnlock();
          this.host.notify('Der Schlüssel dreht sich — die Tür ist offen.');
        } else if (!this.host.beat('hint_keydoor') && hero.time > this.lockedNoticeAt) {
          this.lockedNoticeAt = hero.time + 6000;
          this.host.notify('Verschlossen. Der Schlüssel liegt irgendwo im Labyrinth.');
        }
      }
    }

    // reset rune
    if (this.rune) {
      const on = htx === this.rune.tx && hty === this.rune.ty;
      if (on && this.rune.armed && !this.isGateOpen(this.pz.plates!.gate)) { this.rune.armed = false; this.resetBlocks(); }
      if (!on) this.rune.armed = true;
    }

    // pushing a block: walk against it for a moment
    this.updatePush(bx, by, hero.facing, delta);

    // spikes
    for (const strip of this.spikes) {
      const t = (hero.time + strip.offset) % SPIKE_PERIOD;
      const state = t < SPIKE_DOWN ? 'down' : t < SPIKE_WARN ? 'warn' : 'up';
      if (state === 'up' && strip.state !== 'up') {
        const [sx, sy] = strip.tiles[1] ?? strip.tiles[0];
        if (Math.abs(sx * T - bx) < 360 && Math.abs(sy * T - by) < 260) SoundSystem.playSpikes();
      }
      this.setSpikeState(strip, state);
      if (state !== 'up' || hero.dodging) continue;
      for (const [tx, ty] of strip.tiles) {
        if (bx > tx * T + 3 && bx < tx * T + T - 3 && by > ty * T + 2 && by < ty * T + T - 2) {
          this.host.hurtPlayer(tx * T + T / 2, ty * T + T / 2);
          break;
        }
      }
    }
  }

  private updatePush(bx: number, by: number, facing: Direction, delta: number): void {
    // the pressed direction; a diagonal (thumb slightly off) tries both sides
    const dirs: Partial<Record<Direction, Array<[number, number]>>> = {
      e: [[1, 0]], w: [[-1, 0]], n: [[0, -1]], s: [[0, 1]],
      ne: [[0, -1], [1, 0]], nw: [[0, -1], [-1, 0]], se: [[0, 1], [1, 0]], sw: [[0, 1], [-1, 0]],
    };
    let target: BlockObj | null = null;
    let d: [number, number] | null = null;
    if (this.pz.plates && !this.isGateOpen(this.pz.plates.gate)) {
      for (const dir of dirs[facing] ?? []) {
        for (const b of this.blocks) {
          if (b.moving) continue;
          const cx = b.tx * T + T / 2, cy = b.ty * T + T / 2;
          const touching = dir[0] !== 0
            ? Math.abs(by - cy) <= 14 && (dir[0] > 0 ? cx - T / 2 - (bx + 10) : (bx - 10) - (cx + T / 2)) <= 3 && Math.abs(bx - cx) < T
            : Math.abs(bx - cx) <= 14 && (dir[1] > 0 ? cy - T / 2 - (by + 8) : (by - 8) - (cy + T / 2)) <= 3 && Math.abs(by - cy) < T;
          if (touching) { target = b; d = dir; break; }
        }
        if (target) break;
      }
    }
    if (!target || !d) { this.push = null; return; }
    if (!this.push || this.push.block !== target || this.push.dx !== d[0] || this.push.dy !== d[1]) {
      this.push = { block: target, dx: d[0], dy: d[1], held: 0 };
    }
    this.push.held += delta;
    if (this.push.held >= PUSH_HOLD_MS) {
      this.pushBlock(target, d[0], d[1]);
      this.push = null;
    }
  }

  // ─── Queries for the host ─────────────────────────────────────────────────

  /** EnemyNavigator */
  los(x0: number, y0: number, x1: number, y1: number): boolean { return this.lineOfSight(x0, y0, x1, y1); }

  /** True if nothing solid lies on the straight line between two points. */
  lineOfSight(x0: number, y0: number, x1: number, y1: number): boolean {
    const m = this.maze;
    if (!m) return true;
    const dist = Math.hypot(x1 - x0, y1 - y0);
    const steps = Math.ceil(dist / 12);
    for (let i = 1; i < steps; i++) {
      const x = x0 + ((x1 - x0) * i) / steps, y = y0 + ((y1 - y0) * i) / steps;
      if (isSolid(m, Math.floor(x / T), Math.floor(y / T))) return false;
    }
    return true;
  }

  // ─── Enemy navigation (flow field towards Kael) ───────────────────────────

  private flow: Int16Array | null = null;
  private flowFromTile = -1;

  /** Re-run the BFS from Kael's tile when he steps onto a new tile. */
  updateFlow(x: number, y: number): void {
    const m = this.maze;
    if (!m) return;
    const N = m.size;
    const tx = Math.floor(x / T), ty = Math.floor(y / T);
    const start = ty * N + tx;
    if (start === this.flowFromTile && this.flow) return;
    this.flowFromTile = start;
    const flow = this.flow ?? new Int16Array(N * N);
    flow.fill(-1);
    this.flow = flow;
    if (tx < 0 || ty < 0 || tx >= N || ty >= N || m.solid[start]) return;
    const closed = new Set<number>();
    for (const g of this.gates.values()) if (!g.open) for (const [gx, gy] of g.gate.tiles) closed.add(gy * N + gx);
    const q = new Int32Array(N * N);
    let qh = 0, qt = 0;
    flow[start] = 0; q[qt++] = start;
    while (qh < qt) {
      const i = q[qh++];
      const cx = i % N, d = flow[i] + 1;
      const nbs = [cx > 0 ? i - 1 : -1, cx < N - 1 ? i + 1 : -1, i - N, i + N];
      for (const j of nbs) {
        if (j < 0 || j >= N * N || flow[j] >= 0 || m.solid[j] || closed.has(j)) continue;
        flow[j] = d;
        q[qt++] = j;
      }
    }
  }

  pathTiles(x: number, y: number): number {
    const m = this.maze;
    if (!m || !this.flow) return -1;
    const tx = Math.floor(x / T), ty = Math.floor(y / T);
    if (tx < 0 || ty < 0 || tx >= m.size || ty >= m.size) return -1;
    return this.flow[ty * m.size + tx];
  }

  /** Centre of the neighbouring tile one step closer to Kael. */
  steer(x: number, y: number): { x: number; y: number } | null {
    const m = this.maze;
    const flow = this.flow;
    if (!m || !flow) return null;
    const N = m.size;
    const tx = Math.floor(x / T), ty = Math.floor(y / T);
    const here = tx >= 0 && ty >= 0 && tx < N && ty < N ? flow[ty * N + tx] : -1;
    if (here <= 0) return null;
    let best: [number, number] | null = null, bestD = here;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = tx + dx, ny = ty + dy;
      if (nx < 0 || ny < 0 || nx >= N || ny >= N) continue;
      const d = flow[ny * N + nx];
      if (d >= 0 && d < bestD) { bestD = d; best = [nx, ny]; }
    }
    return best ? { x: best[0] * T + T / 2, y: best[1] * T + T / 2 } : null;
  }

  /** Nearest floor position for a world point (outside the given rooms). */
  snap(x: number, y: number, avoidRooms: string[] = []): { x: number; y: number } {
    const m = this.maze;
    if (!m) return { x, y };
    const tx = Math.floor(x / T), ty = Math.floor(y / T);
    if (!isSolid(m, tx, ty) && !avoidRooms.includes(m.roomAt[ty * m.size + tx])) return { x, y };
    const [fx, fy] = nearestFloor(m, tx, ty, avoidRooms);
    return { x: fx * T + T / 2, y: fy * T + T / 2 };
  }

  /** Tiles Kael can reach with all closed gates except `except` shut. */
  private reachFromHero(hx: number, hy: number, except: string | null): Set<string> {
    const m = this.maze!;
    const blocked = new Set<string>();
    for (const g of this.gates.values()) if (!g.open && g.gate.id !== except) for (const [x, y] of g.gate.tiles) blocked.add(`${x},${y}`);
    const [sx, sy] = nearestFloor(m, Math.floor(hx / T), Math.floor(hy / T));
    return reachable(m, sx, sy, blocked);
  }

  /**
   * Where the main quest should point inside this zone: if a closed gate
   * stands between Kael and the target, point at the puzzle that opens it
   * (the plate room, the song tablet, the key or the locked door, the lever).
   */
  objectiveFor(target: { x: number; y: number }, hero: { x: number; y: number }): { x: number; y: number } {
    const m = this.maze;
    if (!m) return target;
    const N = m.size;
    const tx = Math.max(0, Math.min(N - 1, Math.floor(target.x / T))), ty = Math.max(0, Math.min(N - 1, Math.floor(target.y / T)));
    if (this.reachFromHero(hero.x, hero.y + 12, null).has(`${tx},${ty}`)) return target;
    const at = (t: [number, number]) => ({ x: t[0] * T + T / 2, y: t[1] * T + T / 2 });
    for (const g of this.gates.values()) {
      if (g.open || !this.reachFromHero(hero.x, hero.y + 12, g.gate.id).has(`${tx},${ty}`)) continue;
      const id = g.gate.id;
      if (this.pz.plates?.gate === id) {
        const pr = m.rooms.find(r => r.id === this.pz.plates!.room);
        if (pr) { const b = roomBounds(pr); return { x: ((b.x0 + b.x1) / 2) * T, y: ((b.y0 + b.y1) / 2) * T }; }
      }
      if (this.pz.song?.gate === id) return at(this.pz.song.tablet);
      if (this.pz.keyDoor?.gate === id) return this.key ? { x: this.key.x, y: this.key.y } : at([g.gate.tx, g.gate.ty]);
      const lever = this.levers.find(l => l.gate === id);
      if (lever) return { x: lever.img.x, y: lever.img.y };
    }
    return target;
  }

  /** Minimap: closed gates and the key (if it still lies somewhere). */
  mapMarkers(): { gates: Array<{ x: number; y: number }>; key: { x: number; y: number } | null } {
    const gates: Array<{ x: number; y: number }> = [];
    for (const g of this.gates.values()) if (!g.open) gates.push({ x: g.gate.tx * T + T / 2, y: g.gate.ty * T + T / 2 });
    return { gates, key: this.key ? { x: this.key.x, y: this.key.y } : null };
  }
}
