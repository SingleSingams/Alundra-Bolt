import * as Phaser from 'phaser';
import { Quality } from './Quality';

/** Player magic bolts: fast, long-ranged, gently homing — they must HIT. */
const PLAYER_SPEED = 430;
/** Enemy shots stay slow enough to dodge. */
const ENEMY_SPEED = 230;
const PROJECTILE_LIFETIME = 1100; // player range ≈ 470px > aim-assist range
/** Max turn rate of a homing bolt (radians per second). */
const HOMING_TURN = 7.5;
const TRAIL_INTERVAL_MS = 28;

/** Anything a bolt can home in on (Enemy, Boss). */
export interface HomingTarget {
  x: number;
  y: number;
  active: boolean;
  isDying(): boolean;
}

export class Projectile extends Phaser.GameObjects.Image {
  private lifetime = PROJECTILE_LIFETIME;
  private spent = false;
  private projLevel = 0;
  private target: HomingTarget | null = null;
  private trailTimer = 0;
  isEnemyProjectile: boolean;

  // Piercing: track which enemies this projectile has already hit
  private readonly hitEnemies = new Set<string>();
  private piercingHitsRemaining = 0;
  /** half hearts an enemy shot takes from Kael (set by the shooter) */
  hurt = 1;

  constructor(scene: Phaser.Scene, x: number, y: number, angleDeg: number, isEnemy = false) {
    super(scene, x, y, isEnemy ? 'projectile-enemy' : 'projectile-bolt');
    this.isEnemyProjectile = isEnemy;

    scene.add.existing(this);
    scene.physics.add.existing(this);

    const body = this.body as Phaser.Physics.Arcade.Body;
    body.setAllowGravity(false);
    this.applyLaunch(angleDeg, isEnemy);
  }

  static ensureTexture(scene: Phaser.Scene): void {
    // Player magic bolt: elongated glowing core with a soft halo (points +x)
    if (!scene.textures.exists('projectile-bolt')) {
      const g = scene.add.graphics();
      const W = 40, H = 18;
      for (let i = 6; i >= 1; i--) {
        g.fillStyle(0x7dd3fc, 0.07 * i);
        g.fillEllipse(W / 2 + 2, H / 2, W - i * 3, H - i * 1.6);
      }
      g.fillStyle(0xbae6fd, 0.9);
      g.fillEllipse(W / 2 + 5, H / 2, 22, 8);
      g.fillStyle(0xffffff, 1);
      g.fillEllipse(W / 2 + 8, H / 2, 12, 5);
      g.generateTexture('projectile-bolt', W, H);
      g.destroy();
    }
    if (!scene.textures.exists('projectile-bolt-hot')) {
      const g = scene.add.graphics();
      const W = 44, H = 20;
      for (let i = 6; i >= 1; i--) {
        g.fillStyle(0xfb923c, 0.08 * i);
        g.fillEllipse(W / 2 + 2, H / 2, W - i * 3, H - i * 1.8);
      }
      g.fillStyle(0xfde68a, 0.95);
      g.fillEllipse(W / 2 + 5, H / 2, 24, 9);
      g.fillStyle(0xffffff, 1);
      g.fillEllipse(W / 2 + 8, H / 2, 13, 5);
      g.generateTexture('projectile-bolt-hot', W, H);
      g.destroy();
    }
    if (!scene.textures.exists('projectile-enemy')) {
      const g = scene.add.graphics();
      g.fillStyle(0x9333ea, 0.55);
      g.fillCircle(8, 8, 8);
      g.fillStyle(0xe879f9, 1);
      g.fillCircle(8, 8, 5);
      g.fillStyle(0xf0abfc, 1);
      g.fillCircle(8, 8, 3);
      g.generateTexture('projectile-enemy', 16, 16);
      g.destroy();
    }
  }

  // ─── Pool support ────────────────────────────────────────────────────────

  private playerTextureKey(): string {
    return this.projLevel >= 1 ? 'projectile-bolt-hot' : 'projectile-bolt';
  }

  setLevel(n: number): void {
    this.projLevel = n;
    if (!this.isEnemyProjectile) this.setTexture(this.playerTextureKey());
  }

  /** Lock a homing target (player bolts only). */
  setTarget(target: HomingTarget | null): void {
    this.target = this.isEnemyProjectile ? null : target;
  }

  private applyLaunch(angleDeg: number, isEnemy: boolean): void {
    const body = this.body as Phaser.Physics.Arcade.Body;
    body.setSize(isEnemy ? 10 : 16, isEnemy ? 10 : 16);
    const rad = Phaser.Math.DegToRad(angleDeg);
    const speed = isEnemy ? ENEMY_SPEED : PLAYER_SPEED;
    body.setVelocity(Math.cos(rad) * speed, Math.sin(rad) * speed);
    this.setRotation(isEnemy ? 0 : rad);
    this.setDepth(5000);
  }

  reset(x: number, y: number, angleDeg: number, isEnemy: boolean, piercing = 0, level = 0): void {
    this.hurt = 1;
    this.isEnemyProjectile = isEnemy;
    this.projLevel = isEnemy ? 0 : level;
    this.spent = false;
    this.target = null;
    this.trailTimer = 0;
    this.lifetime = PROJECTILE_LIFETIME;
    this.hitEnemies.clear();
    this.piercingHitsRemaining = piercing;

    this.setTexture(isEnemy ? 'projectile-enemy' : this.playerTextureKey());
    this.setPosition(x, y);
    this.setActive(true);
    this.setVisible(true);
    this.setAlpha(1);
    this.setScale(level >= 2 ? 1.2 : 1);

    const body = this.body as Phaser.Physics.Arcade.Body;
    body.enable = true;
    body.reset(x, y);
    this.applyLaunch(angleDeg, isEnemy);
  }

  deactivate(): void {
    this.spent = true;
    this.target = null;
    this.setActive(false);
    this.setVisible(false);
    const body = this.body as Phaser.Physics.Arcade.Body;
    body.enable = false;
    body.setVelocity(0, 0);
  }

  // ─── Piercing ────────────────────────────────────────────────────────────

  /** Returns 'normal' (spend on hit), 'pierce' (damage but stay alive), or 'skip' (already hit). */
  markHit(enemyId: string): 'normal' | 'pierce' | 'skip' {
    if (this.hitEnemies.has(enemyId)) return 'skip';
    this.hitEnemies.add(enemyId);
    if (this.piercingHitsRemaining > 0) {
      this.piercingHitsRemaining--;
      return 'pierce';
    }
    return 'normal';
  }

  setPiercing(count: number): void {
    this.piercingHitsRemaining = count;
  }

  // ─── Lifecycle ───────────────────────────────────────────────────────────

  update(delta: number): void {
    if (this.spent || !this.scene || !this.active) return;
    this.lifetime -= delta;
    if (this.lifetime <= 0) {
      this.deactivate();
      return;
    }
    if (this.lifetime < 220) {
      this.setAlpha(this.lifetime / 220);
    }

    const body = this.body as Phaser.Physics.Arcade.Body;
    if (!this.isEnemyProjectile) {
      // Homing: steer towards the locked target with a capped turn rate.
      const t = this.target;
      if (t && t.active && !t.isDying()) {
        const current = Math.atan2(body.velocity.y, body.velocity.x);
        const desired = Math.atan2(t.y - this.y, t.x - this.x);
        const diff = Phaser.Math.Angle.Wrap(desired - current);
        const maxTurn = HOMING_TURN * (delta / 1000);
        const next = current + Phaser.Math.Clamp(diff, -maxTurn, maxTurn);
        body.setVelocity(Math.cos(next) * PLAYER_SPEED, Math.sin(next) * PLAYER_SPEED);
      } else if (t) {
        this.target = null;
      }
      this.setRotation(Math.atan2(body.velocity.y, body.velocity.x));
      this.emitTrail(delta);
    }
    this.setDepth(this.y + 0.5);
  }

  /** Short glowing trail behind player bolts (skipped on the low tier). */
  private emitTrail(delta: number): void {
    if (Quality.tier() === 'low' || !this.scene.textures.exists('particle-soft')) return;
    this.trailTimer -= delta;
    if (this.trailTimer > 0) return;
    this.trailTimer = TRAIL_INTERVAL_MS;
    const p = this.scene.add.image(this.x, this.y, 'particle-soft')
      .setTint(this.projLevel >= 1 ? 0xfdba74 : 0x7dd3fc)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setScale(0.55)
      .setAlpha(0.7)
      .setDepth(this.depth - 0.1);
    this.scene.tweens.add({
      targets: p, alpha: 0, scale: 0.15, duration: 260, ease: 'Sine.easeIn',
      onComplete: () => p.destroy(),
    });
  }

  hit(): void {
    if (this.spent || !this.scene) return;
    this.spent = true;
    this.target = null;
    (this.body as Phaser.Physics.Arcade.Body).setVelocity(0, 0);
    this.scene.tweens.add({
      targets: this,
      alpha: 0,
      scaleX: 2.2,
      scaleY: 2.2,
      duration: 130,
      ease: 'Sine.easeOut',
      onComplete: () => this.deactivate(),
    });
  }

  isSpent(): boolean {
    return this.spent;
  }
}
