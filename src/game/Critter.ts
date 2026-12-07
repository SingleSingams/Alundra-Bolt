import * as Phaser from 'phaser';
import { WORLD_WIDTH, WORLD_HEIGHT } from './constants';

/**
 * Small ambient animal (hen, cat, dog, sheep) drawn from a single painted
 * image. All motion is procedural: wander between random points around a
 * home spot, a hop while moving, idle pecks/grazing, facing by direction.
 * With `flee` (the runaway quest hens) it scurries away from Kael, but tires
 * after a short sprint so it can always be caught.
 */
export interface CritterConfig {
  texture: string;
  /** display width in world px */
  width: number;
  x: number;
  y: number;
  /** wander radius around the spawn point */
  roam: number;
  /** walking speed in px/s */
  speed: number;
  /** hop height while moving (px) */
  hop?: number;
  /** idle "peck" (hens) or "graze" (sheep) head bob */
  idleMotion?: 'peck' | 'graze' | 'none';
  flee?: boolean;
  /** stays put (a sitting cat) */
  still?: boolean;
  tint?: number;
  /** additive glow + gentle pulse (will-o'-wisps) */
  glow?: boolean;
}

export class Critter {
  readonly img: Phaser.GameObjects.Image;
  private shadow: Phaser.GameObjects.Image;
  private homeX: number;
  private homeY: number;
  private targetX: number;
  private targetY: number;
  private wait = 0;
  private t = Math.random() * 10;
  private moving = false;
  private idleAnim = 0;
  private sprint = 0;
  private tired = 0;
  private baseScale: number;

  constructor(private scene: Phaser.Scene, private cfg: CritterConfig) {
    this.homeX = cfg.x;
    this.homeY = cfg.y;
    this.targetX = cfg.x;
    this.targetY = cfg.y;
    this.wait = 400 + Math.random() * 2000;
    const frame = scene.textures.getFrame(cfg.texture);
    this.baseScale = cfg.width / frame.realWidth;
    this.shadow = scene.add.image(cfg.x, cfg.y, 'shadow-actor')
      .setDisplaySize(cfg.width * 0.8, Math.max(5, cfg.width * 0.24)).setAlpha(0.7).setDepth(0.12);
    this.img = scene.add.image(cfg.x, cfg.y, cfg.texture).setOrigin(0.5, 0.94).setScale(this.baseScale);
    if (cfg.tint !== undefined) this.img.setTint(cfg.tint);
    if (cfg.glow) {
      this.img.setBlendMode(Phaser.BlendModes.ADD);
      this.shadow.setAlpha(0.25);
    }
    this.img.setFlipX(Math.random() < 0.5);
    this.img.setDepth(cfg.y);
  }

  get x(): number { return this.img.x; }
  get y(): number { return this.img.y; }

  update(delta: number, playerX: number, playerY: number): void {
    if (!this.img.active) return;
    this.t += delta / 1000;
    const { cfg } = this;
    if (this.tired > 0) this.tired -= delta;

    if (cfg.flee && this.tired <= 0) {
      const dx = this.img.x - playerX, dy = this.img.y - playerY;
      const d = Math.hypot(dx, dy);
      if (d < 95) {
        this.sprint += delta;
        if (this.sprint > 1300) {
          // out of breath: stands still for a moment — catchable
          this.sprint = 0;
          this.tired = 1100;
          this.moving = false;
        } else if (!this.moving || this.wait > 0) {
          this.pickAwayTarget(dx / (d || 1), dy / (d || 1));
        }
      } else {
        this.sprint = Math.max(0, this.sprint - delta);
      }
    }

    if (!cfg.still && this.tired <= 0) {
      if (this.wait > 0) {
        this.wait -= delta;
        if (this.wait <= 0) this.pickWanderTarget();
      } else {
        const dx = this.targetX - this.img.x, dy = this.targetY - this.img.y;
        const d = Math.hypot(dx, dy);
        const speed = cfg.speed * (cfg.flee && this.sprint > 0 ? 2.4 : 1);
        if (d < 3) {
          this.moving = false;
          this.wait = 700 + Math.random() * 2600;
          this.idleAnim = cfg.idleMotion && cfg.idleMotion !== 'none' && Math.random() < 0.6 ? 900 : 0;
        } else {
          this.moving = true;
          const step = Math.min(d, (speed * delta) / 1000);
          this.img.x += (dx / d) * step;
          this.img.y += (dy / d) * step;
          if (Math.abs(dx) > 1) this.img.setFlipX(dx < 0);
        }
      }
    }

    // procedural motion: hop while moving, peck/graze while idle
    let lift = 0;
    let angle = 0;
    let squash = 1;
    if (this.moving && cfg.hop) {
      lift = Math.abs(Math.sin(this.t * 14)) * cfg.hop;
    } else if (this.idleAnim > 0) {
      this.idleAnim -= delta;
      if (cfg.idleMotion === 'peck') angle = Math.max(0, Math.sin(this.t * 16)) * 14 * (this.img.flipX ? -1 : 1);
      else if (cfg.idleMotion === 'graze') squash = 1 - Math.max(0, Math.sin(this.t * 4)) * 0.05;
    } else {
      squash = 1 + Math.sin(this.t * 2.2) * 0.015; // breathing
    }
    if (cfg.glow) {
      // wisps float and pulse instead of hopping
      lift = 10 + Math.sin(this.t * 3) * 4;
      this.img.setAlpha(0.65 + Math.sin(this.t * 5) * 0.3);
    }
    this.img.setAngle(angle);
    this.img.setScale(this.baseScale, this.baseScale * squash);
    this.img.setDisplayOrigin(this.img.displayOriginX, this.img.height * 0.94 + lift / this.baseScale);
    this.img.setDepth(this.img.y);
    this.shadow.setPosition(this.img.x, this.img.y - 1);
  }

  private pickWanderTarget(): void {
    for (let i = 0; i < 4; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = Math.sqrt(Math.random()) * this.cfg.roam;
      const tx = this.homeX + Math.cos(a) * r;
      const ty = this.homeY + Math.sin(a) * r * 0.7;
      if (this.isFree(tx, ty)) { this.targetX = tx; this.targetY = ty; return; }
    }
    this.wait = 600;
  }

  private pickAwayTarget(nx: number, ny: number): void {
    // straight away from Kael, else veer left/right; never into a building
    for (const turn of [0, 0.9, -0.9, 1.6, -1.6]) {
      const cos = Math.cos(turn), sin = Math.sin(turn);
      const vx = nx * cos - ny * sin, vy = nx * sin + ny * cos;
      const tx = this.img.x + vx * 70;
      const ty = this.img.y + vy * 70;
      if (Math.hypot(tx - this.homeX, ty - this.homeY) > this.cfg.roam * 2.2) continue;
      if (!this.isFree(tx, ty)) continue;
      this.targetX = tx; this.targetY = ty; this.wait = 0;
      return;
    }
    // cornered: freeze (and get caught)
    this.tired = 900;
  }

  private isFree(x: number, y: number): boolean {
    if (x < 40 || y < 60 || x > WORLD_WIDTH - 40 || y > WORLD_HEIGHT - 40) return false;
    const hits = this.scene.physics.overlapRect(x - 8, y - 8, 16, 16, false, true);
    return hits.length === 0;
  }

  destroy(): void {
    this.img.destroy();
    this.shadow.destroy();
  }
}
