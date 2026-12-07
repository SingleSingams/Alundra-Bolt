import * as Phaser from 'phaser';
import {
  ZoneId, TILE_SIZE, MAP_HEIGHT, WORLD_WIDTH, WORLD_HEIGHT,
  isInCorridor, DRESSING,
} from './constants';
import { AtmosphereSystem } from './AtmosphereSystem';
import { TREE_POSITIONS, drawPath, LayoutRng } from './WorldBuilder';

/**
 * World dressing: turns the bare painted ground into a lived-in place.
 *
 * - soft ground patches (sunlit / shaded) break up the tiling texture
 * - ground-cover clusters (grass, flowers, ferns, mushrooms) — walk-through
 * - landmark props (well, cart, ruins, statue, braziers, crystals) — blocking
 * - a tree / wall border frames each zone; exits stay visibly open
 * - ambient life: butterflies over the meadow, fireflies in the forest
 *
 * Everything is placed with the zone's seeded RNG, so a zone looks the same
 * on every visit of a run. Nothing blocking is ever placed in the west↔east
 * corridor, on protected tiles (NPCs, spawns, secrets) or around the spawn.
 */

const cx = WORLD_WIDTH / 2;
const cy = WORLD_HEIGHT / 2;
/** y of the corridor's middle line (rows 29..31 → 928..1024 px). */
const CORRIDOR_Y = (Math.floor(MAP_HEIGHT / 2) + 0.5) * TILE_SIZE;

export interface DressingContext {
  scene: Phaser.Scene;
  decorGroup: Phaser.GameObjects.Group;
  obstacles: Phaser.Physics.Arcade.StaticGroup;
  zone: ZoneId;
  protectedTiles: Set<string>;
  rng: LayoutRng;
  atmosphere: AtmosphereSystem;
  /** labyrinth zone: walls/torches come from DungeonRuntime, only floor dressing here */
  maze?: boolean;
  /** path zone (ZonePaths): the road + side paths in tiles; the forest mass frames the zone */
  walk?: { road: Array<[number, number]>; branches: Array<Array<[number, number]>> };
}

interface SwayItem { img: Phaser.GameObjects.Image; amp: number; speed: number; phase: number }
type Ctx = DressingContext & { blocked: Set<string>; swayers: SwayItem[]; smoke: Array<{ x: number; y: number }> };

/** What dressZone hands to DecorRuntime for per-frame life. */
export interface DressingResult {
  swayers: SwayItem[];
  /** chimney tops that emit smoke puffs while on screen */
  smoke: Array<{ x: number; y: number }>;
  /** flocks of birds cross the sky now and then */
  birds: boolean;
}

const tileKey = (x: number, y: number) =>
  `${Math.floor(x / TILE_SIZE)},${Math.floor(y / TILE_SIZE)}`;

function ensureBlockerTexture(scene: Phaser.Scene): void {
  if (scene.textures.exists('_blocker')) return;
  const g = scene.add.graphics();
  g.fillStyle(0xffffff, 0); g.fillRect(0, 0, 2, 2);
  g.generateTexture('_blocker', 2, 2); g.destroy();
}

/** Kill looping tweens with their target, so zone changes leave nothing behind. */
function autoKillTweens(scene: Phaser.Scene, obj: Phaser.GameObjects.GameObject): void {
  obj.once(Phaser.GameObjects.Events.DESTROY, () => scene.tweens.killTweensOf(obj));
}

/** True if a blocking prop with footprint (w,h) at base (x,y) would be in the way. */
function spotIsFree(c: Ctx, x: number, y: number, w: number, h: number): boolean {
  if (x < TILE_SIZE * 2 || x > WORLD_WIDTH - TILE_SIZE * 2) return false;
  if (y < TILE_SIZE * 2 || y > WORLD_HEIGHT - TILE_SIZE) return false;
  if (Math.abs(x - cx) < 120 && Math.abs(y - cy) < 120) return false; // spawn plaza
  const x0 = x - w / 2 - 6, x1 = x + w / 2 + 6;
  const y0 = y - h - 6, y1 = y + 6;
  for (let ty = Math.floor(y0 / TILE_SIZE); ty <= Math.floor(y1 / TILE_SIZE); ty++) {
    if (isInCorridor(ty)) return false;
    for (let tx = Math.floor(x0 / TILE_SIZE); tx <= Math.floor(x1 / TILE_SIZE); tx++) {
      const k = `${tx},${ty}`;
      if (c.protectedTiles.has(k) || c.blocked.has(k)) return false;
    }
  }
  return true;
}

function markBlocked(c: Ctx, x: number, y: number, w: number, h: number): void {
  for (let ty = Math.floor((y - h) / TILE_SIZE); ty <= Math.floor(y / TILE_SIZE); ty++)
    for (let tx = Math.floor((x - w / 2) / TILE_SIZE); tx <= Math.floor((x + w / 2) / TILE_SIZE); tx++)
      c.blocked.add(`${tx},${ty}`);
}

interface PropOpts {
  scale?: number;
  flip?: boolean;
  tint?: number;
  shadow?: boolean;
  /** skip the free-spot check (hand-placed village layout) */
  force?: boolean;
}

/** Places one painted prop with its base at (x, y). Returns null if it doesn't fit. */
function addProp(c: Ctx, key: string, x: number, y: number, o: PropOpts = {}): Phaser.GameObjects.Image | null {
  const spec = DRESSING[key];
  if (!spec || !c.scene.textures.exists(key)) return null;
  const s = o.scale ?? 1;
  if (spec.block) {
    const [bw, bh] = spec.block;
    if (!o.force && !spotIsFree(c, x, y, bw * s, bh * s)) return null;
    ensureBlockerTexture(c.scene);
    const blocker = c.obstacles.create(x, y - (bh * s) / 2, '_blocker') as Phaser.Physics.Arcade.Image;
    // refreshBody() sizes a static body from the display size — so size the
    // (invisible) image, not the body, or the blocker collapses to 2x2 px.
    blocker.setDisplaySize(bw * s, bh * s).setVisible(false);
    blocker.refreshBody();
    markBlocked(c, x, y, bw * s, bh * s);
  }
  const frame = c.scene.textures.getFrame(key);
  const scale = (spec.width / frame.realWidth) * s;
  const w = spec.width * s;
  if (o.shadow !== false && spec.block) {
    const sh = c.scene.add.image(x + w * 0.05, y - 2, 'shadow')
      .setDisplaySize(w * 0.95, Math.max(8, w * 0.3)).setAlpha(0.7).setDepth(0.1);
    c.decorGroup.add(sh);
  }
  const img = c.scene.add.image(x, y, key).setOrigin(0.5, 0.92).setScale(scale);
  if (o.flip) img.setFlipX(true);
  if (o.tint !== undefined) img.setTint(o.tint);
  img.setDepth(y);
  c.decorGroup.add(img);
  return img;
}

/** Gentle wind sway for tall plants (pivot at the base). */
function sway(c: Ctx, img: Phaser.GameObjects.Image, amp: number): void {
  // Driven by DecorRuntime.update (one loop over the visible plants) instead
  // of one looping tween per plant — hundreds of tweens cost real frame time.
  c.swayers.push({ img, amp, speed: (Math.PI * 2) / (3200 + c.rng.frac() * 2800), phase: c.rng.frac() * Math.PI * 2 });
}

/** Soft colour blobs on the ground so the tiled texture never reads as a grid. */
function groundPatches(c: Ctx, count: number, tint: number, alpha: number, minSize: number, maxSize: number): void {
  if (!c.scene.textures.exists('light-halo')) return;
  for (let i = 0; i < count; i++) {
    const x = c.rng.between(0, WORLD_WIDTH);
    const y = c.rng.between(0, WORLD_HEIGHT);
    const size = c.rng.between(minSize, maxSize);
    const img = c.scene.add.image(x, y, 'light-halo')
      .setDisplaySize(size, size * (0.55 + c.rng.frac() * 0.3))
      .setTint(tint).setAlpha(alpha).setDepth(0.03);
    img.setAngle(c.rng.between(-30, 30));
    c.decorGroup.add(img);
  }
}

/** Walk-through ground cover in natural clumps. */
function coverClusters(
  c: Ctx, keys: string[], clusters: number, perCluster: [number, number], radius: number,
  o: { swayAmp?: number; tint?: number; avoidCentre?: boolean } = {},
): void {
  for (let i = 0; i < clusters; i++) {
    const ccx = c.rng.between(TILE_SIZE, WORLD_WIDTH - TILE_SIZE);
    const ccy = c.rng.between(TILE_SIZE * 2, WORLD_HEIGHT - TILE_SIZE);
    if (o.avoidCentre && Math.abs(ccx - cx) < 90 && Math.abs(ccy - cy) < 90) continue;
    const n = c.rng.between(perCluster[0], perCluster[1]);
    for (let j = 0; j < n; j++) {
      const a = c.rng.frac() * Math.PI * 2;
      const r = Math.sqrt(c.rng.frac()) * radius;
      const x = ccx + Math.cos(a) * r;
      const y = ccy + Math.sin(a) * r * 0.6;
      if (c.protectedTiles.has(tileKey(x, y))) continue;
      const key = keys[Math.floor(c.rng.frac() * keys.length)];
      const img = addProp(c, key, x, y, {
        scale: 0.8 + c.rng.frac() * 0.4,
        flip: c.rng.frac() < 0.5,
        tint: o.tint,
      });
      if (img && o.swayAmp && (key === 'decor-tall-grass' || key === 'decor-fern')) sway(c, img, o.swayAmp);
    }
  }
}

/** Scatter single blocking props at free random spots. */
function scatterProps(c: Ctx, keys: string[], count: number, o: { tint?: number; halo?: [number, number, number] } = {}): void {
  for (let i = 0; i < count; i++) {
    for (let attempt = 0; attempt < 16; attempt++) {
      const x = c.rng.between(TILE_SIZE * 3, WORLD_WIDTH - TILE_SIZE * 3);
      const y = c.rng.between(TILE_SIZE * 3, WORLD_HEIGHT - TILE_SIZE * 2);
      const key = keys[Math.floor(c.rng.frac() * keys.length)];
      const img = addProp(c, key, x, y, { scale: 0.85 + c.rng.frac() * 0.3, flip: c.rng.frac() < 0.5, tint: o.tint });
      if (!img) continue;
      if (o.halo) c.atmosphere.addLightHalo(x, y - img.displayHeight * 0.5, o.halo[0], o.halo[1], o.halo[2]);
      break;
    }
  }
}

/** A frame of trees (or walls) just inside the world edge; exits stay open. */
function borderFrame(c: Ctx, key: string, spacing: number, rows: number, scale: [number, number], tints: number[]): void {
  if (!c.scene.textures.exists(key)) return;
  const frame = c.scene.textures.getFrame(key);
  const place = (x: number, y: number, row: number) => {
    // keep the west/east exits visible as an opening in the frame
    if ((x < 90 || x > WORLD_WIDTH - 90) && Math.abs(y - CORRIDOR_Y) < 150) return;
    const s = scale[0] + c.rng.frac() * (scale[1] - scale[0]);
    const img = c.scene.add.image(x, y, key).setOrigin(0.5, 0.95).setScale(s);
    img.setFlipX(c.rng.frac() < 0.5);
    img.setTint(tints[Math.floor(c.rng.frac() * tints.length)]);
    // back rows sit lower in the draw order so the frame reads as layered
    img.setDepth(y - row * 2);
    c.decorGroup.add(img);
  };
  const h = frame.realHeight * scale[1];
  for (let row = 0; row < rows; row++) {
    const inset = row * spacing * 0.55;
    const off = row % 2 ? spacing / 2 : 0;
    for (let x = -10 + off; x <= WORLD_WIDTH + 10; x += spacing * (0.85 + c.rng.frac() * 0.3)) {
      place(x, h * 0.55 + inset + c.rng.between(-6, 6), row);                    // top
      place(x, WORLD_HEIGHT + h * 0.35 - inset + c.rng.between(-6, 6), row);      // bottom (mostly off-screen)
    }
    for (let y = 40 + off; y <= WORLD_HEIGHT; y += spacing * (0.85 + c.rng.frac() * 0.3)) {
      place(4 + inset + c.rng.between(-6, 6), y, row);                            // west
      place(WORLD_WIDTH - 4 - inset + c.rng.between(-6, 6), y, row);              // east
    }
  }
}

// ─── Ambient life ──────────────────────────────────────────────────────────

function butterflies(c: Ctx, count: number): void {
  if (!c.scene.textures.exists('butterfly')) return;
  const colors = [0xfde68a, 0xffffff, 0x93c5fd, 0xfca5a5, 0xf5d0fe];
  for (let i = 0; i < count; i++) {
    const hx = c.rng.between(160, WORLD_WIDTH - 160);
    const hy = c.rng.between(160, WORLD_HEIGHT - 160);
    const b = c.scene.add.image(hx, hy, 'butterfly')
      .setTint(colors[i % colors.length]).setScale(0.9).setDepth(4200);
    c.decorGroup.add(b);
    // wing flap: squash the sprite horizontally
    c.scene.tweens.add({ targets: b, scaleX: 0.25, duration: 90 + c.rng.between(0, 40), yoyo: true, repeat: -1 });
    autoKillTweens(c.scene, b);
    const hop = () => {
      if (!b.active) return;
      const tx = hx + Phaser.Math.Between(-110, 110);
      const ty = hy + Phaser.Math.Between(-80, 80);
      b.setFlipX(tx < b.x);
      c.scene.tweens.add({
        targets: b, x: tx, y: ty,
        duration: Phaser.Math.Between(1400, 2600),
        ease: 'Sine.easeInOut',
        onComplete: hop,
      });
    };
    hop();
  }
}

function fireflies(c: Ctx, count: number, tint: number): void {
  if (!c.scene.textures.exists('particle-soft')) return;
  for (let i = 0; i < count; i++) {
    const hx = c.rng.between(120, WORLD_WIDTH - 120);
    const hy = c.rng.between(120, WORLD_HEIGHT - 120);
    const f = c.scene.add.image(hx, hy, 'particle-soft')
      .setTint(tint).setBlendMode(Phaser.BlendModes.ADD).setScale(0.55).setDepth(4300);
    c.decorGroup.add(f);
    c.scene.tweens.add({
      targets: f, alpha: { from: 0.1, to: 0.95 },
      duration: 700 + c.rng.between(0, 900), yoyo: true, repeat: -1, delay: c.rng.between(0, 1500),
    });
    autoKillTweens(c.scene, f);
    const drift = () => {
      if (!f.active) return;
      c.scene.tweens.add({
        targets: f,
        x: hx + Phaser.Math.Between(-70, 70),
        y: hy + Phaser.Math.Between(-50, 50),
        duration: Phaser.Math.Between(2200, 4200),
        ease: 'Sine.easeInOut',
        onComplete: drift,
      });
    };
    drift();
  }
}

// ─── Zone recipes ──────────────────────────────────────────────────────────

function dressGrasslands(c: Ctx): void {
  groundPatches(c, 18, 0xf3e3a0, 0.2, 180, 380); // sun-bleached meadow
  groundPatches(c, 14, 0x1d3512, 0.24, 140, 300); // lush shade
  borderFrame(c, 'decor-tree', 78, 2, [0.56, 0.7], [0xffffff, 0xeef3e4, 0xdde8d2]);

  coverClusters(c, ['decor-grass-tuft', 'decor-grass-tuft', 'decor-flowers-blue'], 46, [3, 6], 46, { swayAmp: 2.5, avoidCentre: true });
  coverClusters(c, ['decor-flowers-blue', 'decor-bush-flower'], 16, [2, 3], 34, { avoidCentre: true });
  coverClusters(c, ['decor-tall-grass'], 22, [1, 3], 40, { swayAmp: 2.5, avoidCentre: true });
  coverClusters(c, ['decor-mushrooms'], 6, [1, 2], 24);

  // Village props, hand-placed around the buildings (see placeVillage).
  const at = (key: string, ox: number, oy: number, o: PropOpts = {}) => addProp(c, key, cx + ox, cy + oy, o);
  at('decor-well', 70, -150);
  // pasture in the south-east: fence line + hay + cart
  for (const fx of [118, 180, 242, 304]) at('decor-fence', fx, 150);
  at('decor-haybales', 175, 220);
  at('decor-haybales', 268, 248, { flip: true, scale: 0.9 });
  at('decor-cart', 110, 262);
  // market + tavern clutter
  at('decor-crates', 262, 98);
  at('decor-crates', -470, -85, { flip: true, scale: 0.9 });
  // west orchard fence by the blacksmith
  for (const fx of [-330, -268]) at('decor-fence', fx, 272);
  // street lanterns along the main roads, each with a warm glow
  // (forced: they're thin, hand-checked against NPCs/paths, and line the plaza)
  const lanterns: Array<[number, number]> = [[-96, -52], [118, -52], [-50, 128], [40, -200], [-300, -52], [330, 108]];
  for (const [lx, ly] of lanterns) {
    const img = at('decor-lantern', lx, ly, { force: true });
    if (img) c.atmosphere.addLightHalo(cx + lx, cy + ly - img.displayHeight * 0.85, 34, 0xffc46b, 0.4);
  }
  butterflies(c, 10);
  // chimneys: tavern, Elara's apothecary, Torvin's forge
  c.smoke.push({ x: cx - 152, y: cy - 206 }, { x: cx - 250, y: cy - 24 }, { x: cx - 200, y: cy + 150 },
    { x: cx - 324, y: cy - 196 }); // + Hilde's bakery oven
  // Brann's woodpile by the west road
  if (c.scene.textures.exists('decor-log')) {
    for (const [lx, ly, sc] of [[-566, 140, 0.3], [-548, 156, 0.28], [-575, 160, 0.26]] as const) {
      const log = c.scene.add.image(cx + lx, cy + ly, 'decor-log').setScale(sc).setOrigin(0.5, 0.8).setDepth(cy + ly);
      c.decorGroup.add(log);
    }
  }
}

/** Path zones: the dirt road and the trodden side tracks along the walk mask. */
function drawWalkPaths(c: Ctx, tint: number): void {
  const px = (p: [number, number]) => ({ x: p[0] * TILE_SIZE + TILE_SIZE / 2, y: p[1] * TILE_SIZE + TILE_SIZE / 2 });
  drawPath(c.scene, c.decorGroup, c.walk!.road.map(px), 34, tint);
  for (const b of c.walk!.branches) drawPath(c.scene, c.decorGroup, b.map(px), 20, tint);
}

function dressForest(c: Ctx): void {
  groundPatches(c, 24, 0x07140a, 0.34, 160, 360); // deep canopy shade
  groundPatches(c, 10, 0xfff0b0, 0.14, 120, 240);  // sun shafts
  // the old forest road along the corridor + a side track to the campfire
  const tint = 0x8d7a62;
  if (c.walk) drawWalkPaths(c, tint);
  else drawPath(c.scene, c.decorGroup, [
    { x: -20, y: CORRIDOR_Y + 4 }, { x: cx * 0.5, y: CORRIDOR_Y - 10 }, { x: cx, y: CORRIDOR_Y + 8 },
    { x: cx * 1.5, y: CORRIDOR_Y - 6 }, { x: WORLD_WIDTH + 20, y: CORRIDOR_Y + 4 },
  ], 30, tint);
  if (!c.walk) {
    drawPath(c.scene, c.decorGroup, [{ x: cx + 10, y: CORRIDOR_Y + 20 }, { x: cx + 15, y: cy + 180 }], 22, tint);
    borderFrame(c, 'decor-tree', 64, 2, [0.58, 0.74], [0xd9e4cf, 0xc6d4ba, 0xb4c4a8]);
  }

  // Hand-placed places (their tiles are clearings in ZoneConfigs, so no
  // random tree/rock sits there; forced past the protected-tile check).
  const forestTint = 0xe4ebdc;
  // hunters' camp (Rowan), north-west: two tents, a raised stand, the fire
  addProp(c, 'decor-tent', 296, 356, { force: true, tint: forestTint });
  addProp(c, 'decor-tent', 238, 424, { force: true, flip: true, scale: 0.88, tint: forestTint });
  addProp(c, 'decor-hunting-stand', 452, 352, { force: true, tint: forestTint });
  addProp(c, 'decor-crates', 420, 446, { force: true, scale: 0.8, tint: forestTint });
  // Morla's songbird shrine, south-east
  const shrine = addProp(c, 'decor-forest-shrine', 1062, 994, { force: true });
  if (shrine) c.atmosphere.addLightHalo(1062, 978, 40, 0xffc46b, 0.4);
  // the fairy ring in the north (flat on the ground; Lina's wisps live here)
  if (c.scene.textures.exists('decor-fairy-ring')) {
    const ring = c.scene.add.image(684, 300, 'decor-fairy-ring').setOrigin(0.5, 0.5);
    ring.setScale(DRESSING['decor-fairy-ring'].width / ring.width).setDepth(0.15);
    c.decorGroup.add(ring);
    c.atmosphere.addLightHalo(684, 300, 70, 0x67e8f9, 0.35);
  }
  // the guardian's glade: an old ring of stones
  for (const [gx, gy] of [[-70, -40], [70, -44], [-82, 40], [84, 36]] as const)
    addProp(c, 'decor-ruin-pillar', 304 + gx, 1136 + gy, { force: true, scale: 0.7, tint: 0xb6bfae, flip: gx > 0 });

  coverClusters(c, ['decor-fern', 'decor-fern', 'decor-grass-tuft'], 44, [2, 4], 44, { swayAmp: 2, tint: 0xd5e0cc });
  coverClusters(c, ['decor-tall-grass'], 14, [1, 2], 30, { swayAmp: 2, tint: 0xb9c6ae });
  coverClusters(c, ['decor-mushrooms'], 22, [1, 3], 26);
  coverClusters(c, ['decor-flowers-blue'], 8, [1, 3], 30);

  // Ruins clearing: the old shrine Arthos once guarded.
  for (let attempt = 0; attempt < 12; attempt++) {
    const rx = c.rng.between(TILE_SIZE * 8, WORLD_WIDTH - TILE_SIZE * 8);
    const ry = c.rng.between(TILE_SIZE * 8, WORLD_HEIGHT - TILE_SIZE * 8);
    if (Math.abs(ry - CORRIDOR_Y) < 200) continue;
    if (!addProp(c, 'decor-statue', rx, ry)) continue;
    addProp(c, 'decor-ruin-pillar', rx - 90, ry + 30);
    addProp(c, 'decor-ruin-pillar', rx + 95, ry + 20, { flip: true, scale: 0.85 });
    for (const [gx, gy] of [[-50, 85], [0, 95], [50, 85]]) addProp(c, 'decor-gravestone', rx + gx, ry + gy);
    break;
  }
  if (!c.walk) {
    scatterProps(c, ['decor-ruin-pillar'], 2, { tint: 0xc9d1c0 });
    scatterProps(c, ['decor-gravestone'], 4, { tint: 0xc9d1c0 });
  }
  fireflies(c, 18, 0xd9f99d);
}

/** The lake decal of the Silberufer and its water ellipse (world px). */
export const LAKE = {
  x: 430, y: 400, width: 660,
  // the painted water inside the decal's shoreline
  water: { cx: 420, cy: 390, rx: 248, ry: 114 },
};

/** A painted building with a blocking footprint at its base (hand-placed). */
function building(c: Ctx, key: string, x: number, y: number, width: number, block: [number, number], flip = false): Phaser.GameObjects.Image | null {
  if (!c.scene.textures.exists(key)) return null;
  ensureBlockerTexture(c.scene);
  const [bw, bh] = block;
  const blocker = c.obstacles.create(x, y - bh / 2, '_blocker') as Phaser.Physics.Arcade.Image;
  blocker.setDisplaySize(bw, bh).setVisible(false); // size the image, then refreshBody
  blocker.refreshBody();
  markBlocked(c, x, y, bw, bh);
  const sh = c.scene.add.image(x + width * 0.05, y - 4, 'shadow')
    .setDisplaySize(width * 0.95, Math.max(10, width * 0.3)).setAlpha(0.7).setDepth(0.1);
  c.decorGroup.add(sh);
  const img = c.scene.add.image(x, y, key).setOrigin(0.5, 0.92);
  img.setScale(width / img.width).setFlipX(flip).setDepth(y);
  c.decorGroup.add(img);
  return img;
}

function dressLakeside(c: Ctx): void {
  groundPatches(c, 16, 0xf3e3a0, 0.16, 160, 340); // sunny meadow
  groundPatches(c, 10, 0x1d3512, 0.2, 140, 280);
  // the road from the village (east) to the lake
  const tint = 0x9c8a6c;
  if (c.walk) {
    drawWalkPaths(c, tint);
  } else {
    drawPath(c.scene, c.decorGroup, [
      { x: WORLD_WIDTH + 20, y: CORRIDOR_Y + 4 }, { x: cx * 1.4, y: CORRIDOR_Y - 8 }, { x: cx, y: CORRIDOR_Y + 6 },
      { x: cx * 0.75, y: CORRIDOR_Y - 30 }, { x: 640, y: 560 },
    ], 30, tint);
    drawPath(c.scene, c.decorGroup, [{ x: cx * 0.8, y: CORRIDOR_Y + 10 }, { x: 430, y: 1060 }], 22, tint);   // to the old house
    drawPath(c.scene, c.decorGroup, [{ x: cx * 1.25, y: CORRIDOR_Y + 10 }, { x: 1060, y: 1050 }], 22, tint); // to the mill
    borderFrame(c, 'decor-tree', 72, 2, [0.56, 0.7], [0xffffff, 0xeef3e4, 0xdde8d2]);
  }

  // The lake: a flat decal + an ellipse of blocking strips over the water.
  if (c.scene.textures.exists('decor-lake')) {
    const lake = c.scene.add.image(LAKE.x, LAKE.y, 'decor-lake').setOrigin(0.5, 0.5);
    lake.setScale(LAKE.width / lake.width).setDepth(0.11);
    c.decorGroup.add(lake);
    ensureBlockerTexture(c.scene);
    const { cx: wx, cy: wy, rx, ry } = LAKE.water;
    for (let y = wy - ry + 10; y < wy + ry - 4; y += 20) {
      const t = (y + 10 - wy) / ry;
      const hw = rx * Math.sqrt(Math.max(0, 1 - t * t)) - 12;
      if (hw < 20) continue;
      const strip = c.obstacles.create(wx, y + 10, '_blocker') as Phaser.Physics.Arcade.Image;
      strip.setDisplaySize(hw * 2, 20).setVisible(false);
      strip.refreshBody();
      markBlocked(c, wx, y + 20, hw * 2, 20);
    }
    // a soft glint on the water
    c.atmosphere.addLightHalo(wx - 40, wy - 20, 110, 0xe0f2fe, 0.18);
  }
  // fishing jetty with Gerold's boat on the east shore (over the water edge)
  const pier = c.scene.add.image(626, 486, 'decor-pier').setOrigin(0.5, 0.85);
  if (c.scene.textures.exists('decor-pier')) {
    pier.setScale(DRESSING['decor-pier'].width / pier.width).setDepth(0.13);
    c.decorGroup.add(pier);
  } else pier.destroy();

  // buildings: the fisher's hut, the old house (Mira & Arthos' home), the mill
  building(c, 'building-fisher-hut', 884, 388, 170, [130, 40]);
  building(c, 'building-farm-ruin', 300, 1086, 190, [150, 46]);
  building(c, 'building-lake-mill', 1104, 1044, 150, [80, 40]);
  c.smoke.push({ x: 852, y: 300 }); // the hut's chimney
  addProp(c, 'decor-crates', 960, 410, { force: true, scale: 0.8 });
  addProp(c, 'decor-haybales', 1010, 1000, { force: true, scale: 0.8, flip: true });
  for (const fx of [190, 250]) addProp(c, 'decor-fence', fx, 1120, { force: true, scale: 0.9 });

  // reeds around the shore (walk-through, swaying)
  if (c.scene.textures.exists('decor-reeds')) {
    const { cx: wx, cy: wy, rx, ry } = LAKE.water;
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2 + c.rng.frac() * 0.25;
      if (Math.abs(a - 0.35) < 0.3) continue; // keep the jetty free
      const x = wx + Math.cos(a) * (rx + 6), y = wy + Math.sin(a) * (ry + 8);
      const img = c.scene.add.image(x, y, 'decor-reeds').setOrigin(0.5, 0.92);
      img.setScale((DRESSING['decor-reeds'].width * (0.8 + c.rng.frac() * 0.5)) / img.width).setDepth(y).setFlipX(c.rng.frac() < 0.5);
      c.decorGroup.add(img);
      sway(c, img, 2.5);
    }
  }

  coverClusters(c, ['decor-grass-tuft', 'decor-grass-tuft', 'decor-flowers-blue'], 36, [3, 5], 46, { swayAmp: 2.5, avoidCentre: true });
  coverClusters(c, ['decor-tall-grass'], 18, [1, 3], 40, { swayAmp: 2.5, avoidCentre: true });
  coverClusters(c, ['decor-flowers-blue', 'decor-bush-flower'], 12, [2, 3], 34, { avoidCentre: true });
  butterflies(c, 10);
}

function dressDungeon(c: Ctx, interior: boolean): void {
  groundPatches(c, 22, 0x000000, 0.42, 160, 340);
  groundPatches(c, 10, interior ? 0x2d2a4a : 0x3b4a36, 0.3, 140, 280);
  if (c.maze) {
    // labyrinth: the walls are the frame; bones and rubble on the floor
    // only (walls and puzzle rooms are protected tiles), no blocking props
    // that could plug a corridor
    coverClusters(c, ['decor-bones'], interior ? 22 : 18, [1, 2], 24);
    coverClusters(c, ['decor-rubble'], interior ? 14 : 16, [1, 1], 8, { tint: 0xb8b4c4 });
    fireflies(c, 10, interior ? 0xa5b4fc : 0xbae6fd);
    return;
  }
  borderFrame(c, 'decor-dungeon-wall', 86, 1, [0.6, 0.72], [interior ? 0x8a84a0 : 0xa09eac]);

  // braziers flank the road through the dungeon, every few tiles
  const step = interior ? 230 : 300;
  for (let x = 170; x < WORLD_WIDTH - 120; x += step) {
    for (const y of [CORRIDOR_Y - 76, CORRIDOR_Y + 92]) {
      // nudge sideways if a boulder sits exactly on the slot
      for (const dx of [0, 36, -36, 72, -72]) {
        if (!addProp(c, 'decor-brazier', x + dx, y)) continue;
        c.atmosphere.addLightHalo(x + dx, y - 30, 64, 0xff9a3c, 0.55);
        break;
      }
    }
  }
  scatterProps(c, ['decor-crystals'], interior ? 10 : 14, { halo: [56, 0x7dd3fc, 0.42] });
  scatterProps(c, ['decor-brazier'], interior ? 6 : 4, { halo: [64, 0xff9a3c, 0.55] });
  coverClusters(c, ['decor-bones'], interior ? 18 : 14, [1, 2], 30);
  coverClusters(c, ['decor-rubble'], interior ? 12 : 14, [1, 1], 10, { tint: 0xb8b4c4 });
  fireflies(c, 8, interior ? 0xa5b4fc : 0xbae6fd); // drifting dust motes / wisps
}

function dressBossRoom(c: Ctx): void {
  groundPatches(c, 16, 0x000000, 0.3, 160, 320);
  groundPatches(c, 10, 0x581c87, 0.2, 160, 300);
  borderFrame(c, 'decor-dungeon-wall', 86, 1, [0.6, 0.72], [0x9d8cb0]);
  for (const [x, y] of [[cx - 360, cy - 240], [cx + 360, cy - 240], [cx - 360, cy + 260], [cx + 360, cy + 260]]) {
    if (addProp(c, 'decor-brazier', x, y)) c.atmosphere.addLightHalo(x, y - 30, 70, 0xc084fc, 0.5);
  }
  scatterProps(c, ['decor-void-crystal'], 16, { halo: [60, 0xa855f7, 0.42] });
  coverClusters(c, ['decor-bones'], 12, [1, 2], 30);
  coverClusters(c, ['decor-rubble'], 6, [1, 1], 10, { tint: 0xb3a6c4 });
  fireflies(c, 10, 0xd8b4fe);
}

/** Dress the current zone. Call after trees/obstacles are placed. */
export function dressZone(ctx: DressingContext): DressingResult {
  const blocked = new Set<string>();
  for (const p of TREE_POSITIONS) blocked.add(tileKey(p.x, p.y));
  for (const o of ctx.obstacles.getChildren()) {
    const img = o as Phaser.Physics.Arcade.Image;
    blocked.add(tileKey(img.x, img.y));
  }
  const c: Ctx = { ...ctx, blocked, swayers: [], smoke: [] };
  switch (ctx.zone) {
    case 'grasslands': dressGrasslands(c); break;
    case 'lakeside': dressLakeside(c); break;
    case 'forest': dressForest(c); break;
    case 'dungeon': dressDungeon(c, false); break;
    case 'dungeon_interior': dressDungeon(c, true); break;
    case 'boss_room': dressBossRoom(c); break;
  }
  // Later placement (resource nodes) must not land inside a prop.
  for (const k of blocked) ctx.protectedTiles.add(k);
  return { swayers: c.swayers, smoke: c.smoke, birds: ctx.zone === 'grasslands' || ctx.zone === 'forest' || ctx.zone === 'lakeside' };
}

/**
 * Per-frame upkeep of the static world: culls everything outside the camera
 * (Phaser draws every visible object, on-screen or not — a zone has ~1000
 * decor images, of which only a few dozen are ever on screen) and drives the
 * wind sway of the visible plants.
 */
export class DecorRuntime {
  private cullables: Array<Phaser.GameObjects.Image | Phaser.GameObjects.Text> = [];
  /** Tall art (trees, buildings) that fades when the hero walks behind it. */
  private occluders: Phaser.GameObjects.Image[] = [];
  private swayers: SwayItem[] = [];
  private nextCullAt = 0;
  private smoke: Array<{ x: number; y: number }> = [];
  private nextSmokeAt = 0;
  private puffPool: Phaser.GameObjects.Image[] = [];
  private birds = false;
  private nextFlockAt = 0;

  constructor(private scene: Phaser.Scene) {}

  /** Collect cullable objects after a zone is built. */
  setup(groups: Array<Phaser.GameObjects.Group>, dressed: DressingResult): void {
    this.cullables = [];
    this.occluders = [];
    this.smoke = dressed.smoke;
    this.birds = dressed.birds;
    this.nextFlockAt = this.scene.time.now + 4000;
    for (const g of groups) {
      for (const child of g.getChildren()) {
        // Graphics draw in absolute coords (no usable bounds); invisible
        // objects (physics blockers) must stay invisible.
        if (!(child instanceof Phaser.GameObjects.Image || child instanceof Phaser.GameObjects.Text)) continue;
        if (!child.visible) continue;
        this.cullables.push(child);
        if (child instanceof Phaser.GameObjects.Image) {
          const key = child.texture.key;
          if (key === 'decor-tree' || key.startsWith('building-') || key === 'decor-statue' || key === 'decor-ruin-pillar') {
            this.occluders.push(child);
          }
        }
      }
    }
    this.swayers = dressed.swayers;
    this.nextCullAt = 0;
  }

  clear(): void {
    this.cullables = [];
    this.occluders = [];
    this.swayers = [];
    this.smoke = [];
    this.birds = false;
  }

  /** `focus`: the hero (feet position + draw depth) — art drawn over him fades. */
  update(time: number, focus?: { x: number; y: number; depth: number }): void {
    if (time >= this.nextCullAt) {
      this.nextCullAt = time + 150;
      const view = this.scene.cameras.main.worldView;
      const cx = view.centerX, cy = view.centerY;
      const hw = view.width / 2 + 48, hh = view.height / 2 + 48;
      for (const o of this.cullables) {
        if (!o.active) continue;
        const inside = Math.abs(o.x - cx) < hw + o.displayWidth && Math.abs(o.y - cy) < hh + o.displayHeight;
        if (o.visible !== inside) o.setVisible(inside);
      }
    }
    for (const s of this.swayers) {
      if (s.img.visible && s.img.active) s.img.angle = Math.sin(time * s.speed + s.phase) * s.amp;
    }
    if (this.smoke.length && time >= this.nextSmokeAt) {
      this.nextSmokeAt = time + 420;
      const view = this.scene.cameras.main.worldView;
      for (const src of this.smoke) if (view.contains(src.x, src.y + 40)) this.puff(src.x, src.y);
    }
    if (this.birds && time >= this.nextFlockAt) {
      this.nextFlockAt = time + 14000 + Math.random() * 12000;
      this.flock();
    }
    if (focus) {
      const bounds = this.tmpRect;
      for (const o of this.occluders) {
        if (!o.visible || !o.active) continue;
        // hero's body (feet up to the head) inside the art and behind it?
        o.getBounds(bounds);
        const covered = o.depth > focus.depth
          && focus.x > bounds.left + 6 && focus.x < bounds.right - 6
          && focus.y - 10 > bounds.top && focus.y - 40 < bounds.bottom;
        const target = covered ? 0.42 : 1;
        if (o.alpha !== target) o.setAlpha(Phaser.Math.Linear(o.alpha, target, 0.25) );
        if (Math.abs(o.alpha - target) < 0.02) o.setAlpha(target);
      }
    }
  }

  private tmpRect = new Phaser.Geom.Rectangle();

  /** One soft smoke puff rising from a chimney (pooled images). */
  private puff(x: number, y: number): void {
    if (!this.scene.textures.exists('particle-soft')) return;
    let p = this.puffPool.find(i => !i.visible && i.active);
    if (!p) {
      p = this.scene.add.image(0, 0, 'particle-soft').setTint(0xd6d3d1).setDepth(4150);
      this.puffPool.push(p);
    }
    const img = p;
    img.setPosition(x + (Math.random() - 0.5) * 3, y).setScale(0.7).setAlpha(0.55).setVisible(true);
    this.scene.tweens.add({
      targets: img,
      x: img.x + 10 + Math.random() * 10,
      y: y - 36 - Math.random() * 14,
      scale: 2.1,
      alpha: 0,
      duration: 2400,
      ease: 'Sine.easeOut',
      onComplete: () => img.setVisible(false),
    });
  }

  /** A small flock of birds crossing the visible sky. */
  private flock(): void {
    if (!this.scene.textures.exists('bird')) return;
    const view = this.scene.cameras.main.worldView;
    const ltr = Math.random() < 0.5;
    const n = 3 + Math.floor(Math.random() * 3);
    const y0 = view.y + view.height * (0.15 + Math.random() * 0.4);
    for (let i = 0; i < n; i++) {
      const sx = ltr ? view.x - 40 - i * 18 : view.right + 40 + i * 18;
      const bird = this.scene.add.image(sx, y0 + (i % 2 ? 12 : -6) * Math.ceil(i / 2), 'bird')
        .setDepth(4600).setScale(0.9 + Math.random() * 0.3).setFlipX(!ltr).setAlpha(0.85);
      this.scene.tweens.add({ targets: bird, scaleY: 0.3, duration: 160 + Math.random() * 60, yoyo: true, repeat: -1 });
      this.scene.tweens.add({
        targets: bird,
        x: ltr ? view.right + 80 : view.x - 80,
        y: bird.y - 40 - Math.random() * 30,
        duration: 6500 + Math.random() * 1500,
        onComplete: () => { this.scene.tweens.killTweensOf(bird); bird.destroy(); },
      });
    }
  }
}
