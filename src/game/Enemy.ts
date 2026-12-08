import * as Phaser from 'phaser';
import { Player } from './Player';
import { ELITE_AFFIXES, eliteName,
  TILE_SIZE, ENEMY_MAX_HP, ENEMY_HIT_INVULN_MS, ENEMY_FLASH_MS,
  ENEMY_SCALE_BY_ZONE, ZoneId,
  ENEMY_KNOCKBACK_SPEED, ENEMY_KNOCKBACK_MS, ENEMY_STUN_MS, ENEMY_FACES_LEFT,
} from './constants';
import type { EliteAffix } from './constants';
import {
  ENEMY_ATTACKS, RANGER_AIM_MS, INTERRUPT_STUN_MS, PERFECT_DODGE_EVENT, FIRST_WINDUP_EVENT,
  inAttackArea, circleCentre, strikeDamage, type EnemyAttackDef,
} from './EnemyAttacks';
import { SoundSystem } from './SoundSystem';
import { Difficulty } from './Difficulty';

const CHASE_RANGE = 150;
const LEASH_RANGE = 250;
const ENEMY_SPEED = 75;
const PATROL_SPEED = 42;
const PATROL_RANGE = TILE_SIZE * 3;
const RANGER_STOP_RANGE = 120;
const RANGER_SHOOT_INTERVAL = 2000;
/** feet below the container origin: enemy (shadow at y=12) and Kael (FEET_Y) */
const ENEMY_FEET = 12;
const PLAYER_FEET = 20;
/** a dashing attacker touching Kael's feet */
const DASH_HIT_DIST = 22;

/** CHASE → WINDUP (telegraph) → STRIKE → RECOVER → CHASE */
type EnemyState = 'PATROL' | 'CHASE' | 'WINDUP' | 'STRIKE' | 'RECOVER';
export type PatrolAxis = 'x' | 'y';
export type EnemyType = 'basic' | 'ranger' | 'shielder' | 'speedrunner' | 'dragon' | 'dragon-red'
  /** shadow wolf: fast pack hunter of the forest */
  | 'wolf'
  /** the corrupted forest guardian (quest mini-boss) */
  | 'guardian'
  /** mud crab of the Silberufer: tough shell, slow */
  | 'crab';

const ENEMY_SPRITE_SCALE = 0.145; // 256px frame → ~37px visual

/** Labyrinth navigation (set in maze zones): sight lines and a flow field to Kael. */
export interface EnemyNavigator {
  los(x0: number, y0: number, x1: number, y1: number): boolean;
  /** next waypoint towards Kael, or null if there is no way / already there */
  steer(x: number, y: number): { x: number; y: number } | null;
  /** walking distance to Kael in tiles (-1 = unreachable) */
  pathTiles(x: number, y: number): number;
}

export class Enemy extends Phaser.GameObjects.Container {
  private sprite: Phaser.GameObjects.Sprite | Phaser.GameObjects.Image;
  private shadow: Phaser.GameObjects.Image;
  private alertBubble: Phaser.GameObjects.Graphics;

  private aiState: EnemyState = 'PATROL';
  private readonly patrolCenter: Phaser.Math.Vector2;
  private readonly patrolAxis: PatrolAxis;
  readonly enemyType: EnemyType;
  private patrolDir = 1;
  private readonly flankAngleOffset: number;
  private alertVisible = false;
  private hp: number;
  private maxHp: number;
  /** name + HP bar above the forest guardian (quest mini-boss) */
  private hpBar?: Phaser.GameObjects.Graphics;
  private contactDamage: number;
  private hitInvulnTimer = 0;
  /** last melee swing / skill pulse that hit this enemy (one hit each) */
  public lastHitId = -1;
  /** pack companion / normal / elite (rewards scale with it) */
  public rank: 'minion' | 'normal' | 'elite' = 'normal';
  public eliteAffix: EliteAffix | null = null;
  private firePatches: Array<{ img: Phaser.GameObjects.Image; until: number }> = [];
  private fireTimer = 800;
  private spriteKey: string | null = null;
  private baseScale = ENEMY_SPRITE_SCALE;
  private motionTime = Math.random() * 10;
  /** painted walk/attack frames exist for this sprite (scripts/build-enemy-anims.mjs) */
  private hasWalkAnim = false;
  private hasAttackAnim = false;
  private attackAnimCooldown = 0;
  private attacking = false;
  /** sprite painted looking left: flip when moving right */
  private facesLeft = false;
  /** ms the movement has pointed against the current facing (turn hysteresis) */
  private turnHold = 0;
  private knockTimer = 0;
  private stunTimer = 0;
  private knockVX = 0;
  private knockVY = 0;
  private dying = false;
  private shieldActive = false;
  private shieldGfx!: Phaser.GameObjects.Graphics;
  private shootCooldown = 0;
  private chaseSpeed: number;
  navigator: EnemyNavigator | null = null;

  // ─── telegraphed attacks (EnemyAttacks.ts) ───────────────────────────────
  /** null: rangers (they aim instead) */
  private attackDef: EnemyAttackDef | null;
  private attackTimer = 0;
  private attackCooldown = 500 + Math.random() * 900;
  /** aim of the current strike (radians, feet → Kael's feet) */
  private attackAngle = 0;
  /** this strike already landed / was dodged */
  private attackResolved = false;
  /** ground marker (separate object: lies on the ground, below everyone) */
  private telegraph: Phaser.GameObjects.Graphics | null = null;
  private aimTimer = 0;
  private aimAngle = 0;
  private aimReady = false;
  /** who is winding up right now (at most MAX_ATTACKERS) */
  private static attackers = new Set<Enemy>();
  private static windupAnnounced = false;

  constructor(scene: Phaser.Scene, x: number, y: number, patrolAxis: PatrolAxis = 'x', zone: ZoneId = 'grasslands', type: EnemyType = 'basic', hpMult = 1, damageMult = 1) {
    super(scene, x, y);

    this.patrolCenter = new Phaser.Math.Vector2(x, y);
    this.patrolAxis = patrolAxis;
    this.enemyType = type;
    this.flankAngleOffset = (Math.random() - 0.5) * 0.9;
    // Difficulty scales with the ZONE (each zone is a readable step), never
    // with the player level — leveling up must make the game easier.
    const zoneScale = ENEMY_SCALE_BY_ZONE[zone] ?? ENEMY_SCALE_BY_ZONE.grasslands;
    this.maxHp = Math.round(ENEMY_MAX_HP * zoneScale.hpMult * hpMult);
    this.hp = this.maxHp;
    this.contactDamage = Math.round(zoneScale.contactDamage * damageMult);
    if (type === 'dragon' || type === 'dragon-red') {
      this.maxHp = Math.round((type === 'dragon-red' ? 8 : 6) * hpMult);
      this.hp = this.maxHp;
      this.contactDamage = Math.round((type === 'dragon-red' ? 4 : 3) * damageMult);
    } else if (type === 'crab') {
      this.maxHp = Math.round(6 * hpMult);
      this.hp = this.maxHp;
    } else if (type === 'guardian') {
      this.maxHp = Math.round(18 * hpMult);
      this.hp = this.maxHp;
      this.contactDamage = Math.round(3 * damageMult);
    }
    this.chaseSpeed = type === 'speedrunner' ? ENEMY_SPEED * 2.1
      : type === 'wolf' ? ENEMY_SPEED * 1.75
      : type === 'guardian' ? ENEMY_SPEED * 0.55
      : type === 'crab' ? ENEMY_SPEED * 0.8
      : type === 'dragon' || type === 'dragon-red' ? ENEMY_SPEED * 0.7
      : ENEMY_SPEED;
    this.attackDef = ENEMY_ATTACKS[type] ?? null;
    this.maxHp = Math.max(1, Math.round(this.maxHp * Difficulty.t.enemyHp));
    this.hp = this.maxHp;

    this.ensureTextures(scene);

    // Real sprite keys for each type (loaded in LoadingScene)
    const realSpriteKey = type === 'shielder' ? 'enemy-orc'
      : type === 'speedrunner' ? 'enemy-rat'
      : type === 'basic' ? 'enemy-goblin'
      : type === 'ranger' ? 'enemy-ranger'
      : type === 'dragon' ? 'enemy-dark-dragon'
      : type === 'dragon-red' ? 'enemy-red-dragon'
      : type === 'wolf' ? 'enemy-wolf'
      : type === 'guardian' ? 'enemy-guardian'
      : type === 'crab' ? 'enemy-crab'
      : null;

    const fallbackKey = type === 'ranger' ? 'enemy-ranger'
      : type === 'shielder' ? 'enemy-shielder'
      : type === 'speedrunner' ? 'enemy-speedrunner'
      : (type === 'dragon' || type === 'dragon-red') ? 'enemy'
      : 'enemy';

    this.shadow = scene.add.image(0, 12, 'shadow-actor').setAlpha(0.9).setScale(0.75, 0.4);

    if (realSpriteKey && scene.textures.exists(realSpriteKey)) {
      const spriteScale = (type === 'dragon' || type === 'dragon-red') ? ENEMY_SPRITE_SCALE * 1.45
        : type === 'guardian' ? ENEMY_SPRITE_SCALE * 3.9
        : type === 'wolf' ? ENEMY_SPRITE_SCALE * 1.4
        : type === 'crab' ? ENEMY_SPRITE_SCALE * 1.15
        : type === 'speedrunner' ? ENEMY_SPRITE_SCALE * 1.05
        : ENEMY_SPRITE_SCALE * 1.1;
      const spr = scene.add.sprite(0, 0, realSpriteKey, 0).setScale(spriteScale);
      // Feet on the shadow: the painted frame's feet line is y=224 of 256.
      spr.setOrigin(0.5, 0.875);
      spr.y = 12;
      if (scene.anims.exists(`${realSpriteKey}-idle`)) spr.play(`${realSpriteKey}-idle`);
      this.hasWalkAnim = (scene.anims.get(`${realSpriteKey}-walk`)?.frames.length ?? 0) > 1;
      this.hasAttackAnim = (scene.anims.get(`${realSpriteKey}-attack`)?.frames.length ?? 0) > 1;
      spr.on(Phaser.Animations.Events.ANIMATION_COMPLETE, (anim: Phaser.Animations.Animation) => {
        if (anim.key.endsWith('-attack')) this.attacking = false;
      });
      if (this.hasWalkAnim) spr.anims.setProgress(Math.random()); // packs don't step in sync
      this.sprite = spr;
      this.spriteKey = realSpriteKey;
      this.facesLeft = ENEMY_FACES_LEFT.includes(realSpriteKey);
      this.baseScale = spriteScale;
    } else {
      this.sprite = scene.add.image(0, 0, fallbackKey);
    }
    this.alertBubble = scene.add.graphics();
    this.shieldGfx = scene.add.graphics();

    if (type === 'shielder') {
      this.shieldActive = true;
      this.drawShield();
    }

    this.add([this.shadow, this.sprite, this.shieldGfx, this.alertBubble]);

    scene.add.existing(this);
    scene.physics.add.existing(this);

    const body = this.body as Phaser.Physics.Arcade.Body;
    if (type === 'guardian') {
      // a big, slow tree spirit: a wider body and a bigger shadow
      body.setSize(46, 24);
      body.setOffset(-23, -2);
      this.shadow.setScale(2.4, 0.9);
      // the painted figure is wide and low: its head is ~60% of the frame above the feet
      this.addNameplate('Verderbter Hüter', '#e9d5ff', 0xa855f7, 0.6);
    } else {
      body.setSize(18, 14);
      body.setOffset(-9, 2);
    }
    body.setCollideWorldBounds(true);
  }

  private ensureTextures(scene: Phaser.Scene): void {
    // Basic enemy – red orc-like creature
    if (!scene.textures.exists('enemy')) {
      const g = scene.add.graphics();
      const s = 24;
      // Legs
      g.fillStyle(0x7f1d1d, 1); g.fillRect(5, 16, 5, 7); g.fillRect(14, 16, 5, 7);
      // Body
      g.fillStyle(0xb91c1c, 1); g.fillRect(3, 7, 18, 10);
      // Belly
      g.fillStyle(0xef4444, 1); g.fillRect(5, 9, 14, 6);
      // Arms
      g.fillStyle(0xb91c1c, 1); g.fillRect(0, 8, 4, 7); g.fillRect(20, 8, 4, 7);
      // Claws
      g.fillStyle(0xfef2f2, 1);
      g.fillRect(0, 14, 2, 2); g.fillRect(2, 15, 2, 2);
      g.fillRect(20, 14, 2, 2); g.fillRect(22, 15, 2, 2);
      // Head
      g.fillStyle(0xef4444, 1); g.fillRect(4, 0, 16, 8);
      // Horns
      g.fillStyle(0x7f1d1d, 1);
      g.fillTriangle(4, 0, 7, 0, 5, -4);
      g.fillTriangle(17, 0, 20, 0, 19, -4);
      // Eyes
      g.fillStyle(0xfef08a, 1); g.fillCircle(9, 4, 3); g.fillCircle(15, 4, 3);
      g.fillStyle(0x111111, 1); g.fillCircle(9, 5, 1.5); g.fillCircle(15, 5, 1.5);
      g.generateTexture('enemy', s, 24); g.destroy();
    }

    // Ranger enemy – blue hooded archer
    if (!scene.textures.exists('enemy-ranger')) {
      const g = scene.add.graphics();
      const s = 22;
      // Legs
      g.fillStyle(0x1e3a8a, 1); g.fillRect(4, 15, 4, 6); g.fillRect(14, 15, 4, 6);
      // Cloak / body
      g.fillStyle(0x1d4ed8, 1); g.fillEllipse(s / 2, 11, 16, 12);
      g.fillStyle(0x2563eb, 1); g.fillRect(3, 7, s - 6, 7);
      // Arms
      g.fillStyle(0x1d4ed8, 1); g.fillRect(0, 8, 4, 6); g.fillRect(s - 4, 8, 4, 6);
      // Bow
      g.lineStyle(2, 0x7c3aed, 1);
      g.beginPath(); g.arc(s - 3, 10, 5, -Math.PI * 0.6, Math.PI * 0.6); g.strokePath();
      g.lineStyle(1, 0xfef3c7, 0.9);
      g.lineBetween(s - 3, 5, s - 3, 15);
      // Head / hood
      g.fillStyle(0x1e3a8a, 1); g.fillEllipse(s / 2, 4, 12, 10);
      g.fillStyle(0x3b82f6, 1); g.fillEllipse(s / 2, 5, 8, 6);
      // Eyes
      g.fillStyle(0x7dd3fc, 1); g.fillCircle(8, 4, 2); g.fillCircle(s - 8, 4, 2);
      g.fillStyle(0x111111, 1); g.fillCircle(8, 5, 1); g.fillCircle(s - 8, 5, 1);
      g.generateTexture('enemy-ranger', s, 22); g.destroy();
    }

    // Shielder – stocky grey armored enemy
    if (!scene.textures.exists('enemy-shielder')) {
      const g = scene.add.graphics();
      const s = 28;
      // Legs / greaves
      g.fillStyle(0x44403c, 1); g.fillRect(5, 17, 7, 8); g.fillRect(16, 17, 7, 8);
      g.fillStyle(0x78716c, 1); g.fillRect(5, 21, 7, 2); g.fillRect(16, 21, 7, 2);
      // Body armor
      g.fillStyle(0x57534e, 1); g.fillRect(4, 7, 20, 11);
      g.fillStyle(0x78716c, 1); g.fillRect(5, 8, 18, 5);
      // Pauldrons (shoulder pads)
      g.fillStyle(0x44403c, 1); g.fillEllipse(4, 9, 8, 6); g.fillEllipse(s - 4, 9, 8, 6);
      // Shield
      g.fillStyle(0x1e3a8a, 1); g.fillRect(-4, 8, 8, 12);
      g.lineStyle(1.5, 0x93c5fd, 1); g.strokeRect(-4, 8, 8, 12);
      g.fillStyle(0x3b82f6, 1); g.fillCircle(-1, 14, 3);
      // Head / helm
      g.fillStyle(0x57534e, 1); g.fillRect(7, 0, 14, 8);
      g.fillStyle(0x78716c, 1); g.fillRect(6, 2, 16, 4);
      // Eye slit
      g.fillStyle(0x111111, 1); g.fillRect(9, 3, 10, 2);
      g.fillStyle(0x7dd3fc, 0.8); g.fillRect(10, 3, 8, 1);
      g.generateTexture('enemy-shielder', s, 26); g.destroy();
    }

    // Speedrunner – slim orange demon
    if (!scene.textures.exists('enemy-speedrunner')) {
      const g = scene.add.graphics();
      const s = 20;
      // Tail
      g.fillStyle(0x92400e, 1);
      g.fillTriangle(s - 2, 10, s + 4, 6, s + 2, 14);
      // Legs (blurred motion)
      g.fillStyle(0xd97706, 1); g.fillRect(3, 14, 4, 6); g.fillRect(13, 14, 4, 6);
      g.fillStyle(0x92400e, 0.5); g.fillRect(1, 14, 4, 4); g.fillRect(11, 14, 4, 4);
      // Body
      g.fillStyle(0xd97706, 1); g.fillRect(3, 6, 14, 9);
      g.fillStyle(0xfbbf24, 1); g.fillRect(4, 7, 12, 5);
      // Arms
      g.fillStyle(0xd97706, 1); g.fillRect(0, 7, 3, 6); g.fillRect(s - 3, 7, 3, 6);
      // Head
      g.fillStyle(0xf59e0b, 1); g.fillEllipse(s / 2, 4, 12, 8);
      // Horns
      g.fillStyle(0x78350f, 1);
      g.fillTriangle(5, 1, 8, 1, 6, -3);
      g.fillTriangle(12, 1, 15, 1, 14, -3);
      // Eyes (angry)
      g.fillStyle(0xff0000, 1); g.fillCircle(7, 4, 2); g.fillCircle(13, 4, 2);
      g.fillStyle(0x111111, 1); g.fillCircle(7, 5, 1); g.fillCircle(13, 5, 1);
      // Speed lines
      g.lineStyle(1.5, 0xfef3c7, 0.7);
      g.lineBetween(-3, 7, 2, 7); g.lineBetween(-4, 11, 1, 11);
      g.generateTexture('enemy-speedrunner', s + 6, 21); g.destroy();
    }
  }

  private drawShield(): void {
    this.shieldGfx.clear();
    if (!this.shieldActive) return;
    this.shieldGfx.lineStyle(2.5, 0x93c5fd, 0.85);
    this.shieldGfx.strokeCircle(0, 0, 16);
    this.shieldGfx.fillStyle(0x3b82f6, 0.18);
    this.shieldGfx.fillCircle(0, 0, 16);
  }

  update(player: Player, delta: number = 16): void {
    if (this.eliteAffix === 'burning') this.updateFire(player, delta);
    if (this.dying) return;
    if (this.hitInvulnTimer > 0) {
      this.hitInvulnTimer = Math.max(0, this.hitInvulnTimer - delta);
    }
    if (this.shootCooldown > 0) {
      this.shootCooldown = Math.max(0, this.shootCooldown - delta);
    }
    if (this.attackCooldown > 0) this.attackCooldown -= delta;

    const dist = Phaser.Math.Distance.Between(this.x, this.y, player.x, player.y);
    const body = this.body as Phaser.Physics.Arcade.Body;

    // Being hit interrupts the AI: a short knockback burst, then a stun
    // where the enemy stands still — melee no longer trades hits for free.
    if (this.knockTimer > 0) {
      this.knockTimer = Math.max(0, this.knockTimer - delta);
      body.setVelocity(this.knockVX, this.knockVY);
      this.setDepth(this.y + 1);
      return;
    }
    if (this.stunTimer > 0) {
      this.stunTimer = Math.max(0, this.stunTimer - delta);
      body.setVelocity(0, 0);
      this.setDepth(this.y + 1);
      return;
    }

    switch (this.aiState) {
      case 'PATROL':
        // in a labyrinth only what can see Kael comes for him
        if (dist < CHASE_RANGE && (!this.navigator || this.navigator.los(this.x, this.y, player.x, player.y))) {
          this.enterChase();
        } else {
          this.doPatrol(body);
        }
        break;

      case 'WINDUP':
        this.updateWindup(player, body, delta);
        break;

      case 'STRIKE':
        this.updateStrike(player, body, delta);
        break;

      case 'RECOVER':
        // winded after the strike: the moment to hit back
        body.setVelocity(0, 0);
        this.attackTimer -= delta;
        if (this.attackTimer <= 0) {
          this.aiState = 'CHASE';
          this.sprite.setTint(0xffd6d0);
          const [lo, hi] = this.attackDef!.cooldownMs;
          this.attackCooldown = lo + Math.random() * (hi - lo);
        }
        break;

      case 'CHASE':
        if (this.aimTimer > 0) {
          this.updateAim(player, body, delta);
        } else if (dist > LEASH_RANGE) {
          this.enterPatrol(body);
        } else if (this.navigator && !this.navigator.los(this.x, this.y, player.x, player.y)) {
          // around the corner: follow the corridors instead of hugging a wall
          const next = this.navigator.pathTiles(this.x, this.y) <= 30 ? this.navigator.steer(this.x, this.y) : null;
          if (!next) { this.enterPatrol(body); break; }
          const ndx = next.x - this.x, ndy = next.y - this.y;
          const nl = Math.hypot(ndx, ndy) || 1;
          body.setVelocity((ndx / nl) * this.chaseSpeed, (ndy / nl) * this.chaseSpeed);
        } else if (this.enemyType === 'ranger' && dist < RANGER_STOP_RANGE) {
          body.setVelocity(0, 0);
          this.tryBeginAim(player);
        } else if (!this.tryBeginAttack(player, body)) {
          this.doChase(player, body);
          if (this.enemyType === 'ranger') this.tryBeginAim(player);
        }
        break;
    }

    this.setDepth(this.y + 1);
    this.updateWalkAnim(body);
  }

  /**
   * Procedural motion for the single-pose painted sprites: a stepping bob +
   * lean while moving, a slow breathing squash while idle, facing flip.
   */
  private updateWalkAnim(body: Phaser.Physics.Arcade.Body): void {
    if (!this.spriteKey || !(this.sprite instanceof Phaser.GameObjects.Sprite)) return;
    if (Math.abs(body.velocity.x) > 2 && !this.attacking) {
      // turn only once the new direction holds for a moment: an enemy pressing
      // against Kael crosses his x every few frames and would flicker
      const want = (body.velocity.x < 0) !== this.facesLeft;
      if (want === this.sprite.flipX) this.turnHold = 0;
      else if ((this.turnHold += this.scene.game.loop.delta) > 140) {
        this.sprite.setFlipX(want);
        this.turnHold = 0;
      }
    }
    if (this.hasWalkAnim) { this.updatePaintedAnim(body, this.sprite); return; }
    const speed = Math.hypot(body.velocity.x, body.velocity.y);
    const dt = this.scene.game.loop.delta;
    if (speed > 2) {
      this.motionTime += dt * (0.012 + speed * 0.00006);
      const step = Math.abs(Math.sin(this.motionTime));
      this.sprite.y = 12 - step * 2;
      this.sprite.angle = Math.sin(this.motionTime) * 2.2;
      this.sprite.setScale(this.baseScale);
    } else {
      this.motionTime += dt * 0.003;
      const breathe = Math.sin(this.motionTime);
      this.sprite.y = 12;
      this.sprite.angle = 0;
      this.sprite.setScale(this.baseScale, this.baseScale * (1 + breathe * 0.025));
    }
  }

  /** The archer's aim line has run its course: loose the arrow now. */
  wantsShoot(_player: Player): boolean {
    return this.enemyType === 'ranger' && !this.dying && this.aimReady;
  }

  /** Archer in range: show the aim line first (RANGER_AIM_MS), then shoot. */
  private tryBeginAim(player: Player): void {
    if (this.shootCooldown > 0 || this.aimTimer > 0 || this.aimReady || this.dying) return;
    if (this.navigator && !this.navigator.los(this.x, this.y, player.x, player.y)) return;
    if (Phaser.Math.Distance.Between(this.x, this.y, player.x, player.y) > RANGER_STOP_RANGE + 30) return;
    this.aimTimer = RANGER_AIM_MS;
    this.aimAngle = Math.atan2(player.y - this.y, player.x - this.x);
    this.prepareTelegraph();
  }

  private updateAim(player: Player, body: Phaser.Physics.Arcade.Body, delta: number): void {
    body.setVelocity(0, 0);
    this.aimTimer -= delta;
    const t = Phaser.Math.Clamp(1 - this.aimTimer / RANGER_AIM_MS, 0, 1);
    // follows Kael for the first half, then the shot is locked: step aside
    if (t < 0.5) this.aimAngle = Math.atan2(player.y - this.y, player.x - this.x);
    this.faceAngle(this.aimAngle);
    const g = this.telegraph!;
    g.clear();
    const len = 230;
    const ex = this.x + Math.cos(this.aimAngle) * len;
    const ey = this.y + Math.sin(this.aimAngle) * len;
    g.lineStyle(6, 0xef4444, 0.12 + 0.18 * t).lineBetween(this.x, this.y, ex, ey);
    g.lineStyle(1.5 + t * 1.5, t < 0.5 ? 0xfca5a5 : 0xef4444, 0.45 + 0.5 * t).lineBetween(this.x, this.y, ex, ey);
    if (this.aimTimer <= 0) {
      this.aimTimer = 0;
      this.aimReady = true;
      g.clear();
    }
  }

  /** Painted frames: walk cycle while moving (pace follows the speed), the
   *  idle pose breathing while standing, the attack plays through once. */
  private updatePaintedAnim(body: Phaser.Physics.Arcade.Body, spr: Phaser.GameObjects.Sprite): void {
    const key = this.spriteKey!;
    const speed = Math.hypot(body.velocity.x, body.velocity.y);
    const dt = this.scene.game.loop.delta;
    if (this.attackAnimCooldown > 0) this.attackAnimCooldown -= dt;
    spr.y = 12;
    spr.angle = 0;
    if (this.attacking) { spr.setScale(this.baseScale); return; }
    if (speed > 6) {
      if (spr.anims.currentAnim?.key !== `${key}-walk`) spr.play({ key: `${key}-walk`, startFrame: Math.floor(Math.random() * 8) });
      spr.anims.timeScale = Phaser.Math.Clamp(speed / 70, 0.6, 2.2);
      spr.setScale(this.baseScale);
    } else {
      if (spr.anims.currentAnim?.key !== `${key}-idle`) spr.play(`${key}-idle`);
      this.motionTime += dt * 0.003;
      spr.setScale(this.baseScale, this.baseScale * (1 + Math.sin(this.motionTime) * 0.025));
    }
  }

  /** Strike animation (contact range / a shot), at most every ~0.9 s. */
  playAttackAnim(towardX?: number): void {
    if (!this.hasAttackAnim || this.attacking || this.attackAnimCooldown > 0 || this.dying) return;
    const spr = this.sprite as Phaser.GameObjects.Sprite;
    if (towardX !== undefined) spr.setFlipX((towardX < this.x) !== this.facesLeft);
    this.attacking = true;
    this.attackAnimCooldown = 900;
    spr.setScale(this.baseScale);
    spr.play(`${this.spriteKey}-attack`);
  }

  markShot(): void {
    this.shootCooldown = RANGER_SHOOT_INTERVAL;
    this.aimReady = false;
    this.playAttackAnim();
  }

  /** The locked aim (degrees) — the arrow flies where the line pointed. */
  getShootAngle(_playerX: number, _playerY: number): number {
    return this.aimAngle * (180 / Math.PI);
  }

  // ─── telegraphed melee ───────────────────────────────────────────────────

  /** wind-up length on this difficulty */
  private windupMs(): number { return this.attackDef!.windupMs * Difficulty.t.windup; }

  private strikeDamageNow(): number {
    const rankMult = this.rank === 'elite' ? 1.25 : this.rank === 'minion' ? 0.75 : 1;
    return Difficulty.damage(Math.max(1, Math.round(strikeDamage(this.attackDef!, this.contactDamage) * rankMult)));
  }

  private feet(): { x: number; y: number } { return { x: this.x, y: this.y + ENEMY_FEET }; }

  private faceAngle(angle: number): void {
    if (this.sprite instanceof Phaser.GameObjects.Sprite || this.sprite instanceof Phaser.GameObjects.Image) {
      const left = Math.cos(angle) < 0;
      this.sprite.setFlipX(left !== this.facesLeft);
    }
  }

  private prepareTelegraph(): void {
    if (!this.telegraph) this.telegraph = this.scene.add.graphics().setDepth(0.5);
    this.scene.tweens.killTweensOf(this.telegraph);
    this.telegraph.setAlpha(1).setVisible(true).clear();
  }

  /** In range, off cooldown and a free attacker slot: start the wind-up. */
  private tryBeginAttack(player: Player, body: Phaser.Physics.Arcade.Body): boolean {
    const def = this.attackDef;
    if (!def || this.attackCooldown > 0) return false;
    const f = this.feet();
    const px = player.x, py = player.y + PLAYER_FEET;
    if (Phaser.Math.Distance.Between(f.x, f.y, px, py) > def.trigger) return false;
    if (Enemy.attackers.size >= Difficulty.t.maxAttackers && !Enemy.attackers.has(this)) return false;
    if (this.navigator && !this.navigator.los(this.x, this.y, player.x, player.y)) return false;
    Enemy.attackers.add(this);
    this.aiState = 'WINDUP';
    this.attackTimer = this.windupMs();
    this.attackAngle = Math.atan2(py - f.y, px - f.x);
    this.attackResolved = false;
    body.setVelocity(0, 0);
    this.faceAngle(this.attackAngle);
    this.prepareTelegraph();
    // painted strike: hold the wind-up pose until the blow
    if (this.hasAttackAnim && this.sprite instanceof Phaser.GameObjects.Sprite) {
      const spr = this.sprite;
      this.attacking = true;
      spr.setScale(this.baseScale);
      spr.play(`${this.spriteKey}-attack`);
      const frames = spr.anims.currentAnim?.frames;
      if (frames && frames.length > 2) spr.anims.pause(frames[1]);
    }
    SoundSystem.playEnemyWindup();
    if (!Enemy.windupAnnounced) { Enemy.windupAnnounced = true; this.scene.events.emit(FIRST_WINDUP_EVENT); }
    return true;
  }

  private updateWindup(player: Player, body: Phaser.Physics.Arcade.Body, delta: number): void {
    const def = this.attackDef!;
    body.setVelocity(0, 0);
    this.attackTimer -= delta;
    const t = Phaser.Math.Clamp(1 - this.attackTimer / this.windupMs(), 0, 1);
    const f = this.feet();
    if (t < def.trackFor) {
      this.attackAngle = Math.atan2(player.y + PLAYER_FEET - f.y, player.x - f.x);
      this.faceAngle(this.attackAngle);
    }
    // the attacker glows hotter as the blow comes
    const pulse = Math.sin(this.scene.time.now * (0.02 + t * 0.03)) > 0;
    this.sprite.setTint(pulse ? 0xff8a65 : 0xffd0c0);
    this.sprite.x = t > 0.65 ? Math.sin(this.scene.time.now * 0.09) * 1.3 : 0;
    this.drawTelegraph(t, false);
    if (this.attackTimer <= 0) this.beginStrike(player, body);
  }

  private beginStrike(player: Player, body: Phaser.Physics.Arcade.Body): void {
    const def = this.attackDef!;
    this.aiState = 'STRIKE';
    this.sprite.x = 0;
    this.sprite.setTint(0xffffff);
    if (this.hasAttackAnim && this.sprite instanceof Phaser.GameObjects.Sprite) this.sprite.anims.resume();
    SoundSystem.playEnemyStrike();
    if (def.shape === 'line') {
      // the lunge itself is the hit: dash along the marked lane
      const speed = def.dashSpeed ?? 500;
      this.attackTimer = (def.reach / speed) * 1000;
      body.setVelocity(Math.cos(this.attackAngle) * speed, Math.sin(this.attackAngle) * speed);
      this.drawTelegraph(1, true);
    } else {
      this.attackTimer = 150;
      this.drawTelegraph(1, true);
      const f = this.feet();
      if (inAttackArea(def, f.x, f.y, this.attackAngle, player.x, player.y + PLAYER_FEET)) {
        const src = def.shape === 'circle' ? circleCentre(def, f.x, f.y, this.attackAngle) : f;
        this.landStrike(player, src.x, src.y - PLAYER_FEET);
      }
      if (def.shape === 'arc' && (this.enemyType === 'dragon' || this.enemyType === 'dragon-red')) this.breathFx(f.x, f.y);
    }
    this.fadeTelegraph();
  }

  private updateStrike(player: Player, body: Phaser.Physics.Arcade.Body, delta: number): void {
    const def = this.attackDef!;
    this.attackTimer -= delta;
    if (def.shape === 'line') {
      const speed = def.dashSpeed ?? 500;
      body.setVelocity(Math.cos(this.attackAngle) * speed, Math.sin(this.attackAngle) * speed);
      const f = this.feet();
      if (!this.attackResolved
          && Phaser.Math.Distance.Between(f.x, f.y, player.x, player.y + PLAYER_FEET) < DASH_HIT_DIST) {
        this.landStrike(player, this.x, this.y);
      }
      const b = body.blocked;
      if (b.left || b.right || b.up || b.down) this.attackTimer = 0; // ran into a wall
    } else {
      body.setVelocity(0, 0);
    }
    if (this.attackTimer <= 0) this.enterRecover(body);
  }

  /** The blow connects — unless Kael is mid-roll: then it's a perfect dodge. */
  private landStrike(player: Player, fromX: number, fromY: number): void {
    if (this.attackResolved) return;
    this.attackResolved = true;
    if (player.isInAir()) {
      this.scene.events.emit(PERFECT_DODGE_EVENT, this.x, this.y);
      return;
    }
    player.takeDamage(this.strikeDamageNow(), fromX, fromY);
  }

  private enterRecover(body: Phaser.Physics.Arcade.Body): void {
    this.aiState = 'RECOVER';
    this.attackTimer = this.attackDef!.recoverMs;
    body.setVelocity(0, 0);
    this.sprite.setTint(0xd6d3d1); // winded, greyish: hit it now
    Enemy.attackers.delete(this);
  }

  /** A strong hit (skills) breaks the wind-up; the enemy staggers instead. */
  private cancelAttack(): void {
    Enemy.attackers.delete(this);
    this.aiState = 'CHASE';
    this.attackCooldown = 900;
    this.sprite.x = 0;
    this.telegraph?.clear();
    if (this.attacking && this.sprite instanceof Phaser.GameObjects.Sprite) {
      this.attacking = false;
      this.sprite.anims.resume();
      if (this.spriteKey) this.sprite.play(`${this.spriteKey}-idle`);
    }
  }

  private fadeTelegraph(): void {
    const g = this.telegraph;
    if (!g) return;
    this.scene.tweens.add({ targets: g, alpha: 0, delay: 90, duration: 240, onComplete: () => g.clear() });
  }

  /** The ground marker: outline + a fill that grows until the blow (t=1). */
  private drawTelegraph(t: number, flash: boolean): void {
    const def = this.attackDef!;
    const g = this.telegraph;
    if (!g) return;
    g.clear();
    const f = this.feet();
    const a = this.attackAngle;
    // strong enough to read on the dark forest floor and the bright meadow
    const edge = flash ? 0xfff7ed : t > 0.75 ? 0xfecaca : 0xf87171;
    const fill = flash ? 0xfda4af : 0xdc2626;
    const baseA = flash ? 0.6 : 0.2;
    const growA = flash ? 0 : 0.28 + 0.25 * t;
    g.lineStyle(2.5, edge, flash ? 1 : 0.7 + 0.3 * t);
    switch (def.shape) {
      case 'ring':
      case 'circle': {
        const c = circleCentre(def, f.x, f.y, a);
        g.fillStyle(fill, baseA).fillCircle(c.x, c.y, def.reach);
        if (!flash) g.fillStyle(fill, growA).fillCircle(c.x, c.y, def.reach * t);
        g.strokeCircle(c.x, c.y, def.reach);
        break;
      }
      case 'arc': {
        const half = Phaser.Math.DegToRad(def.spread / 2);
        g.fillStyle(fill, baseA).slice(f.x, f.y, def.reach, a - half, a + half, false).fillPath();
        if (!flash && t > 0.02) g.fillStyle(fill, growA).slice(f.x, f.y, def.reach * t, a - half, a + half, false).fillPath();
        g.beginPath().slice(f.x, f.y, def.reach, a - half, a + half, false).strokePath();
        break;
      }
      case 'line': {
        const ux = Math.cos(a), uy = Math.sin(a);
        const w = def.spread / 2;
        const V = Phaser.Math.Vector2;
        const lane = (len: number) => [
          new V(f.x - uy * w, f.y + ux * w),
          new V(f.x + ux * len - uy * w, f.y + uy * len + ux * w),
          new V(f.x + ux * len + uy * w, f.y + uy * len - ux * w),
          new V(f.x + uy * w, f.y - ux * w),
        ];
        g.fillStyle(fill, baseA).fillPoints(lane(def.reach), true);
        if (!flash && t > 0.02) g.fillStyle(fill, growA).fillPoints(lane(def.reach * t), true);
        g.strokePoints(lane(def.reach), true);
        break;
      }
    }
  }

  /** Dragon breath: a short burst of embers along the cone. */
  private breathFx(x: number, y: number): void {
    if (!this.scene.textures.exists('particle-soft')) return;
    const def = this.attackDef!;
    for (let i = 0; i < 7; i++) {
      const ang = this.attackAngle + Phaser.Math.FloatBetween(-0.5, 0.5) * Phaser.Math.DegToRad(def.spread);
      const d = Phaser.Math.FloatBetween(0.35, 1) * def.reach;
      const img = this.scene.add.image(x, y - 6, 'particle-soft')
        .setTint(i % 2 ? 0xf97316 : 0xfde047).setBlendMode(Phaser.BlendModes.ADD).setScale(0.8).setDepth(y + 2);
      this.scene.tweens.add({
        targets: img, x: x + Math.cos(ang) * d, y: y - 6 + Math.sin(ang) * d, scale: 1.8, alpha: 0,
        duration: 320 + i * 20, ease: 'Cubic.easeOut', onComplete: () => img.destroy(),
      });
    }
  }

  /** Called into the fight (the Tyrant's shadow wolves): hunt Kael at once. */
  alert(): void {
    if (this.aiState === 'PATROL') this.enterChase();
  }

  /** Fade away without a death reward (the Tyrant's shadows when he falls). */
  dissolve(): void {
    if (this.dying) return;
    this.dying = true;
    Enemy.attackers.delete(this);
    this.telegraph?.clear();
    (this.body as Phaser.Physics.Arcade.Body).enable = false;
    this.scene.tweens.add({ targets: this, alpha: 0, duration: 500, onComplete: () => this.destroy() });
  }

  private enterChase(): void {
    this.aiState = 'CHASE';
    this.sprite.setTint(0xffd6d0); // subtle alert warmth — painted art drowns under a hard red
    this.showAlert();
  }

  private enterPatrol(body: Phaser.Physics.Arcade.Body): void {
    this.aiState = 'PATROL';
    this.sprite.clearTint();
    body.setVelocity(0, 0);
    this.hideAlert();
  }

  private doPatrol(body: Phaser.Physics.Arcade.Body): void {
    const isX = this.patrolAxis === 'x';
    const current = isX ? this.x : this.y;
    const center = isX ? this.patrolCenter.x : this.patrolCenter.y;

    if (current >= center + PATROL_RANGE) {
      this.patrolDir = -1;
    } else if (current <= center - PATROL_RANGE) {
      this.patrolDir = 1;
    } else {
      // bumped into a wall/rock: turn around instead of walking in place
      const b = body.blocked;
      if (this.patrolDir > 0 && (isX ? b.right : b.down)) this.patrolDir = -1;
      else if (this.patrolDir < 0 && (isX ? b.left : b.up)) this.patrolDir = 1;
    }

    if (isX) {
      body.setVelocity(PATROL_SPEED * this.patrolDir, 0);
    } else {
      body.setVelocity(0, PATROL_SPEED * this.patrolDir);
    }
  }

  private doChase(player: Player, body: Phaser.Physics.Arcade.Body): void {
    const dx = player.x - this.x;
    const dy = player.y - this.y;
    const len = Math.sqrt(dx * dx + dy * dy);
    if (len <= 1) return;

    if (this.enemyType === 'ranger') {
      // Rangers maintain optimal firing distance
      if (len < RANGER_STOP_RANGE - 20) {
        // Too close: back away
        body.setVelocity(-(dx / len) * this.chaseSpeed * 0.75, -(dy / len) * this.chaseSpeed * 0.75);
      } else if (len <= RANGER_STOP_RANGE + 50) {
        // In optimal range: strafe slightly
        body.setVelocity(-(dy / len) * 28, (dx / len) * 28);
      } else {
        // Too far: close in
        body.setVelocity((dx / len) * this.chaseSpeed, (dy / len) * this.chaseSpeed);
      }
      return;
    }

    // waiting for the next strike: hold a step away instead of standing on Kael
    if (this.attackDef && len < 26) { body.setVelocity(0, 0); return; }

    // Basic / shielder / speedrunner: approach with per-enemy angle offset (flanking spread)
    const rawAngle = Math.atan2(dy, dx);
    const adjustedAngle = rawAngle + this.flankAngleOffset;
    body.setVelocity(
      Math.cos(adjustedAngle) * this.chaseSpeed,
      Math.sin(adjustedAngle) * this.chaseSpeed
    );
  }

  private showAlert(): void {
    if (this.alertVisible) return;
    this.alertVisible = true;
    this.alertBubble.clear();

    // Exclamation bubble above enemy
    this.alertBubble.fillStyle(0xfef08a, 1);
    this.alertBubble.fillRoundedRect(-6, -26, 12, 14, 3);
    this.alertBubble.fillStyle(0xfbbf24, 1);
    this.alertBubble.fillRect(-1.5, -23, 3, 6);
    this.alertBubble.fillRect(-1.5, -15, 3, 3);

    this.scene.time.delayedCall(600, () => this.hideAlert());
  }

  private hideAlert(): void {
    this.alertVisible = false;
    this.alertBubble.clear();
  }

  getState(): EnemyState {
    return this.aiState;
  }

  canBeHit(): boolean {
    return !this.dying && this.hitInvulnTimer <= 0;
  }

  isDying(): boolean {
    return this.dying;
  }

  getContactDamage(): number {
    return this.contactDamage;
  }

  /** `knock` scales the push (quick combo slashes barely nudge, the
   *  finisher and skills hurl); `stunMs` overrides the brief AI pause. */
  takeDamage(amount: number, onDeath: (x: number, y: number) => void, fromX?: number, fromY?: number, knock = 1, stunMs?: number): boolean {
    if (!this.canBeHit()) return false;
    // Winding up / striking: light hits don't stop the blow (dodge it or
    // break it with a skill) — only a strong stun interrupts, never an elite's.
    const attacking = this.aiState === 'WINDUP' || this.aiState === 'STRIKE';
    const breaks = attacking && (stunMs ?? 0) >= INTERRUPT_STUN_MS
      && this.rank !== 'elite' && this.enemyType !== 'guardian';
    if (breaks) this.cancelAttack();
    // Knockback away from the attacker + a brief stun (also on shield block).
    if (fromX !== undefined && fromY !== undefined && (!attacking || breaks)) {
      const dx = this.x - fromX;
      const dy = this.y - fromY;
      const len = Math.hypot(dx, dy) || 1;
      this.knockVX = (dx / len) * ENEMY_KNOCKBACK_SPEED * knock;
      this.knockVY = (dy / len) * ENEMY_KNOCKBACK_SPEED * knock;
      this.knockTimer = ENEMY_KNOCKBACK_MS;
      // quick slashes only nudge: no stun-lock, the enemy still gets to attack
      this.stunTimer = stunMs ?? (knock < 1 ? 70 : ENEMY_STUN_MS);
    }
    if (this.shieldActive) {
      this.shieldActive = false;
      this.shieldGfx.clear();
      this.hitInvulnTimer = ENEMY_HIT_INVULN_MS;
      return false;
    }
    this.hp = Math.max(0, this.hp - amount);
    this.hitInvulnTimer = ENEMY_HIT_INVULN_MS;
    if (this.enemyType === 'guardian' || this.eliteAffix === 'armored') {
      // a rooted tree spirit / an armored elite: barely pushed back, never stunned long
      this.knockVX *= 0.25;
      this.knockVY *= 0.25;
      this.stunTimer = Math.min(this.stunTimer, this.enemyType === 'guardian' ? 0 : 120);
    }
    if (this.hpBar) this.drawHpBar();

    // White hit flash — Phaser 4 uses setTint + setTintMode(FILL) instead of setTintFill
    this.sprite.setTint(0xffffff);
    (this.sprite as Phaser.GameObjects.Image & { setTintMode?: (m: number) => void })
      .setTintMode?.(1); // 1 = FILL in Phaser 4
    this.scene.time.delayedCall(ENEMY_FLASH_MS, () => {
      if (this.dying) return;
      this.sprite.clearTint();
      if (this.aiState === 'RECOVER') this.sprite.setTint(0xd6d3d1);
      else if (this.aiState === 'CHASE') {
        this.sprite.setTint(0xffd6d0); // subtle alert warmth — painted art drowns under a hard red
      }
    });

    // Knockback away from attacker not required; keep simple
    if (this.hp <= 0) {
      this.die(onDeath);
    }
    return true;
  }

  private drawHpBar(): void {
    const g = this.hpBar;
    if (!g) return;
    const top = g.getData('top') as number;
    const w = (g.getData('w') as number) ?? 56;
    const color = (g.getData('color') as number) ?? 0xa855f7;
    g.clear();
    g.fillStyle(0x1c1917, 0.85).fillRoundedRect(-w / 2 - 2, top - 2, w + 4, 8, 3);
    g.fillStyle(color, 1).fillRoundedRect(-w / 2, top, Math.max(0, w * (this.hp / this.maxHp)), 4, 2);
  }

  /** Name + HP bar over the head (guardian, elites). `headFrac`: how much of
   *  the 256px frame the figure fills above its feet. */
  private addNameplate(name: string, textColor: string, barColor: number, headFrac: number, barW = 56): void {
    const top = 12 - this.sprite.displayHeight * headFrac - 2;
    this.hpBar = this.scene.add.graphics();
    this.hpBar.setData('top', top).setData('w', barW).setData('color', barColor);
    const label = this.scene.add.text(0, top - 12, name, {
      fontFamily: 'Georgia, serif', fontSize: '11px', color: textColor, stroke: '#1c1917', strokeThickness: 3,
    }).setOrigin(0.5, 1).setResolution(2);
    this.add([this.hpBar, label]);
    this.drawHpBar();
  }

  // ─── packs & elites ───────────────────────────────────────────────────────

  /** Pack companion: half the health, a bit smaller (dies in 1–2 hits). */
  makeMinion(): void {
    this.rank = 'minion';
    this.maxHp = Math.max(1, Math.ceil(this.maxHp * 0.5));
    this.hp = this.maxHp;
    this.baseScale *= 0.82;
    this.sprite.setScale(this.baseScale);
    this.shadow.setScale(this.shadow.scaleX * 0.85, this.shadow.scaleY * 0.85);
  }

  /** Elite: tougher, bigger, golden nameplate, an aura and one affix. */
  makeElite(affix: EliteAffix): void {
    this.rank = 'elite';
    this.eliteAffix = affix;
    this.maxHp = Math.ceil(this.maxHp * (affix === 'armored' ? 3 : 2));
    this.hp = this.maxHp;
    if (affix === 'swift') this.chaseSpeed *= 1.45;
    this.baseScale *= 1.22;
    this.sprite.setScale(this.baseScale);
    this.shadow.setScale(this.shadow.scaleX * 1.2, this.shadow.scaleY * 1.2);
    const tint = ELITE_AFFIXES[affix].color;
    if (this.scene.textures.exists('particle-soft')) {
      const aura = this.scene.add.image(0, 8, 'particle-soft').setTint(tint).setBlendMode(Phaser.BlendModes.ADD)
        .setScale(2.6, 1.2).setAlpha(0.55);
      this.addAt(aura, 0);
      this.scene.tweens.add({ targets: aura, alpha: 0.25, duration: 650, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
      aura.once(Phaser.GameObjects.Events.DESTROY, () => this.scene?.tweens.killTweensOf(aura));
    }
    this.addNameplate(eliteName(this.enemyType, affix), '#fde68a', tint, 0.62, 46);
  }

  /** Burning elites leave fire behind that hurts Kael. */
  private updateFire(player: Player, delta: number): void {
    const now = this.scene.time.now;
    for (let i = this.firePatches.length - 1; i >= 0; i--) {
      const f = this.firePatches[i];
      if (now > f.until) {
        this.scene.tweens.killTweensOf(f.img);
        f.img.destroy();
        this.firePatches.splice(i, 1);
      } else if (Phaser.Math.Distance.Between(player.x, player.y, f.img.x, f.img.y) < 20) {
        player.takeDamage(Difficulty.damage(1), f.img.x, f.img.y);
      }
    }
    if (this.dying || this.aiState !== 'CHASE') return;
    this.fireTimer -= delta;
    if (this.fireTimer > 0 || !this.scene.textures.exists('particle-soft')) return;
    this.fireTimer = 1500;
    const img = this.scene.add.image(this.x, this.y + 8, 'particle-soft').setTint(0xf97316)
      .setBlendMode(Phaser.BlendModes.ADD).setScale(1.5, 0.8).setDepth(this.y - 2);
    this.scene.tweens.add({ targets: img, alpha: 0.55, scaleX: 1.8, duration: 260, yoyo: true, repeat: -1 });
    this.firePatches.push({ img, until: now + 3200 });
  }

  destroy(fromScene?: boolean): void {
    for (const f of this.firePatches) { this.scene?.tweens.killTweensOf(f.img); f.img.destroy(); }
    this.firePatches = [];
    Enemy.attackers.delete(this);
    if (this.telegraph) { this.scene?.tweens.killTweensOf(this.telegraph); this.telegraph.destroy(); this.telegraph = null; }
    super.destroy(fromScene);
  }

  private die(onDeath: (x: number, y: number) => void): void {
    this.dying = true;
    Enemy.attackers.delete(this);
    this.telegraph?.clear();
    this.aimTimer = 0;
    this.aimReady = false;
    const body = this.body as Phaser.Physics.Arcade.Body;
    body.enable = false;
    this.hideAlert();

    const deathX = this.x;
    const deathY = this.y;

    this.scene.tweens.add({
      targets: this,
      alpha: 0,
      scaleX: 0.4,
      scaleY: 0.4,
      duration: 320,
      ease: 'Sine.easeIn',
      onComplete: () => {
        onDeath(deathX, deathY);
        this.destroy();
      },
    });
  }
}
