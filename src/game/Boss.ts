import * as Phaser from 'phaser';
import { GAME_EVENTS, WORLD_WIDTH, WORLD_HEIGHT, BOSS_PHASE2_AT, BOSS_PHASE3_AT, bossMaxHp } from './constants';
import { Difficulty } from './Difficulty';
import { BOSS_PHASE3_LINE } from './StoryScript';
import type { Player } from './Player';
import { SoundSystem } from './SoundSystem';
import { PERFECT_DODGE_EVENT, HIT_TOLERANCE, inArc } from './EnemyAttacks';
import {
  BOSS_TUNING, BOSS_PATTERN_GAP_MS, BOSS_SUMMON_EVENT,
  pickPattern, meteorSpots, voidRingRadius, inWaveBand, type BossPattern, type BossPhase,
} from './BossPatterns';

const BOSS_SPEED_P1 = 64;
const BOSS_SPEED_P2 = 112;
/** he prefers breathing range to hugging Kael */
const KEEP_DIST = 100;
/** feet below the container origin: the Tyrant (shadow at y=30) and Kael */
const BOSS_FEET = 28;
const PLAYER_FEET = 20;
const BOSS_HIT_INVULN_MS = 180; // below the combo's swing interval
const BOSS_FLASH_MS = 80;
const BAR_W = 46;
const BAR_H = 5;

export class Boss extends Phaser.GameObjects.Container {
  private sprite: Phaser.GameObjects.Image | Phaser.GameObjects.Sprite;
  /** True when the real dark-dragon art sheet drives the boss. */
  private usesRealArt = false;
  private shadow: Phaser.GameObjects.Image;
  private hpBar: Phaser.GameObjects.Graphics;
  private nameLabel: Phaser.GameObjects.Text;

  private maxHp = bossMaxHp(2);
  private hp = this.maxHp;
  private phase = 1;
  private invulnTimer = 0;
  private dying = false;
  private speed = BOSS_SPEED_P1;
  private phaseTriggered = false;
  private phase3Triggered = false;
  private shootCooldown = 0;
  /** Phase 1: a single aimed bolt now and then; later phases fire spreads faster. */
  private shootInterval = 2000;
  private isTeleporting = false;
  private teleportTimer = 0;
  private teleportInterval = 7000;
  private lastPlayerX = 0;
  private lastPlayerY = 0;

  // ─── attack patterns (BossPatterns.ts) ──────────────────────────────────
  private pattern: BossPattern | null = null;
  private patternStage: 'windup' | 'active' = 'windup';
  private patternTimer = 0;
  /** until the next pattern (bolts fly in between) */
  private patternGap = 2400;
  private lastPattern: BossPattern | null = null;
  private summonCooldown = 0;
  private breathAngle = 0;
  private breathFxTimer = 0;
  private struck = false;
  private summonSpots: Array<{ x: number; y: number }> = [];
  private meteors: Array<{ x: number; y: number; t: number; fallAt: number; rock: Phaser.GameObjects.Image | null; done: boolean }> = [];
  private wave: { x: number; y: number; t: number; hit: boolean } | null = null;
  private strafeDir = 1;
  private strafeTimer = 0;
  /** phase 3: ms since the void fire rose (< 0: not yet) */
  private ringElapsed = -1;
  private ringTick = 0;
  /** phase 3: ms until the next few meteors (drizzle) */
  private drizzleTimer = 0;
  private readonly arenaX: number;
  private readonly arenaY: number;
  /** ground markers (below everyone) */
  private tele: Phaser.GameObjects.Graphics;

  constructor(scene: Phaser.Scene, x: number, y: number, ngPlus = 0, attackDamage = 2) {
    super(scene, x, y);

    this.ensureTextures(scene);

    // The Void Tyrant: painted art of Arthos, the fallen knight corrupted by
    // the void (faces left in the source art; flipped towards the player).
    if (scene.textures.exists('boss-tyrant')) {
      this.usesRealArt = true;
      this.shadow = scene.add.image(0, 30, 'shadow').setAlpha(0.7).setScale(1.5, 0.9);
      const spr = scene.add.sprite(0, 30, 'boss-tyrant', 0).setScale(0.36);
      spr.setOrigin(0.5, 0.875);
      this.sprite = spr;
      // Menacing hover/breathing — he never quite touches the ground.
      scene.tweens.add({
        targets: spr,
        y: 24,
        duration: 1300,
        yoyo: true,
        repeat: -1,
        ease: 'Sine.easeInOut',
      });
    } else {
      this.shadow = scene.add.image(0, 18, 'shadow').setAlpha(0.65).setScale(0.85, 0.6);
      this.sprite = scene.add.image(0, 0, 'boss');
    }
    this.hpBar = scene.add.graphics();
    this.nameLabel = scene.add.text(0, -43, 'Leere-Tyrann', {
      fontFamily: 'ui-monospace, monospace',
      fontSize: '7px',
      color: '#f87171',
      stroke: '#000000',
      strokeThickness: 2,
      resolution: 2,
    }).setOrigin(0.5, 0);

    this.add([this.shadow, this.sprite, this.hpBar, this.nameLabel]);
    // the HUD's top bar names him and shows his health — no second bar overhead
    this.hpBar.setVisible(false);
    this.nameLabel.setVisible(false);

    scene.add.existing(this);
    scene.physics.add.existing(this);

    const body = this.body as Phaser.Physics.Arcade.Body;
    if (this.usesRealArt) {
      body.setSize(44, 34);
      body.setOffset(-22, 2);
      this.nameLabel.setY(-56);
    } else {
      body.setSize(32, 26);
      body.setOffset(-16, 2);
    }
    body.setCollideWorldBounds(true);

    this.maxHp = Math.round(bossMaxHp(attackDamage, ngPlus) * Difficulty.t.bossHp);
    this.hp = this.maxHp;
    this.shootCooldown = 1600; // a moment to read the room before the first bolt
    this.drawHpBar();
    this.arenaX = x;
    this.arenaY = y + BOSS_FEET;
    this.tele = scene.add.graphics().setDepth(0.5);
  }

  private ensureTextures(scene: Phaser.Scene): void {
    if (!scene.textures.exists('boss')) {
      const g = scene.add.graphics();
      const s = 40;
      g.fillStyle(0x7f1d1d, 1);
      g.fillRect(2, 9, s - 4, s - 11);
      g.fillStyle(0xb91c1c, 1);
      g.fillRect(3, 10, s - 6, 5);
      // Crown horns
      g.fillStyle(0xfbbf24, 1);
      g.fillTriangle(5, 9, 9, 0, 13, 9);
      g.fillTriangle(18, 9, 20, 2, 22, 9);
      g.fillTriangle(s - 13, 9, s - 9, 0, s - 5, 9);
      // Glowing eyes
      g.fillStyle(0xff4444, 1);
      g.fillCircle(11, 19, 5);
      g.fillCircle(s - 11, 19, 5);
      g.fillStyle(0xdc2626, 1);
      g.fillCircle(11, 19, 3);
      g.fillCircle(s - 11, 19, 3);
      g.fillStyle(0xffffff, 0.7);
      g.fillCircle(9, 17, 1.5);
      g.fillCircle(s - 13, 17, 1.5);
      // Grimace
      g.fillStyle(0x450a0a, 1);
      g.fillRect(11, 27, 18, 4);
      g.fillStyle(0xffffff, 1);
      g.fillRect(12, 28, 3, 3);
      g.fillRect(18, 28, 3, 3);
      g.fillRect(24, 28, 3, 3);
      g.generateTexture('boss', s, s);
      g.destroy();
    }

    if (!scene.textures.exists('boss-p2')) {
      const g = scene.add.graphics();
      const s = 40;
      g.fillStyle(0x581c87, 1);
      g.fillRect(2, 9, s - 4, s - 11);
      g.fillStyle(0x7e22ce, 1);
      g.fillRect(3, 10, s - 6, 5);
      g.fillStyle(0xfbbf24, 1);
      g.fillTriangle(5, 9, 9, 0, 13, 9);
      g.fillTriangle(18, 9, 20, 2, 22, 9);
      g.fillTriangle(s - 13, 9, s - 9, 0, s - 5, 9);
      g.fillStyle(0xff00ff, 1);
      g.fillCircle(11, 19, 5);
      g.fillCircle(s - 11, 19, 5);
      g.fillStyle(0xd946ef, 1);
      g.fillCircle(11, 19, 3);
      g.fillCircle(s - 11, 19, 3);
      g.fillStyle(0xffffff, 0.7);
      g.fillCircle(9, 17, 1.5);
      g.fillCircle(s - 13, 17, 1.5);
      g.fillStyle(0x3b0764, 1);
      g.fillRect(11, 27, 18, 4);
      g.fillStyle(0xffffff, 1);
      g.fillRect(12, 28, 3, 3);
      g.fillRect(18, 28, 3, 3);
      g.fillRect(24, 28, 3, 3);
      g.generateTexture('boss-p2', s, s);
      g.destroy();
    }
  }

  private drawHpBar(): void {
    this.hpBar.clear();
    const bx = -BAR_W / 2;
    const by = -34;
    const fillW = Math.max(0, (this.hp / this.maxHp) * BAR_W);

    this.hpBar.fillStyle(0x111827, 0.9);
    this.hpBar.fillRect(bx - 1, by - 1, BAR_W + 2, BAR_H + 2);

    const color = this.phase === 1 ? 0xdc2626 : 0x9333ea;
    this.hpBar.fillStyle(color, 1);
    this.hpBar.fillRect(bx, by, fillW, BAR_H);
  }

  update(player: Player, delta: number): void {
    if (this.dying) return;
    const playerX = player.x;
    const playerY = player.y;
    this.lastPlayerX = playerX;
    this.lastPlayerY = playerY;
    // Source art faces left: turn towards the player.
    if (this.usesRealArt) (this.sprite as Phaser.GameObjects.Sprite).setFlipX(playerX > this.x);

    if (this.invulnTimer > 0) {
      this.invulnTimer = Math.max(0, this.invulnTimer - delta);
    }
    if (this.summonCooldown > 0) this.summonCooldown -= delta;

    const body = this.body as Phaser.Physics.Arcade.Body;
    if (this.pattern) {
      body.setVelocity(0, 0);
      this.updatePattern(player, delta);
    } else if (!this.isTeleporting) {
      this.move(player, body, delta);
      this.patternGap -= delta;
      if (this.patternGap <= 0) this.startPattern(player);
    }

    this.shootCooldown = Math.max(0, this.shootCooldown - delta);
    if (this.phase >= 2 && !this.isTeleporting && !this.pattern) {
      this.teleportTimer = Math.max(0, this.teleportTimer - delta);
      if (this.teleportTimer <= 0) {
        this.teleportTimer = this.teleportInterval;
        this.doTeleport();
      }
    }

    this.updateDrizzle(player, delta);
    this.updateMeteors(player, delta);
    this.updateWave(player, delta);
    this.updateVoidRing(player, delta);
    this.drawMarkers();
    this.setDepth(this.y + 1);
  }

  /** Keep breathing range: close in, back off a little, circle around. */
  private move(player: Player, body: Phaser.Physics.Arcade.Body, delta: number): void {
    const dx = player.x - this.x;
    const dy = player.y + PLAYER_FEET - (this.y + BOSS_FEET);
    const len = Math.hypot(dx, dy) || 1;
    const ux = dx / len, uy = dy / len;
    this.strafeTimer -= delta;
    if (this.strafeTimer <= 0) { this.strafeTimer = 2400; this.strafeDir = Math.random() < 0.5 ? -1 : 1; }
    if (len > KEEP_DIST + 25) body.setVelocity(ux * this.speed, uy * this.speed);
    else if (len < KEEP_DIST - 45) body.setVelocity(-ux * this.speed * 0.45, -uy * this.speed * 0.45);
    else body.setVelocity(-uy * this.speed * 0.4 * this.strafeDir, ux * this.speed * 0.4 * this.strafeDir);
  }

  // ─── patterns ────────────────────────────────────────────────────────────

  private kaelAngle(player: Player): number {
    return Math.atan2(player.y + PLAYER_FEET - (this.y + BOSS_FEET), player.x - this.x);
  }

  /** A blow lands — unless Kael is mid-roll (perfect dodge). */
  private hurt(player: Player, dmg: number, fromX: number, fromY: number): void {
    if (player.isInAir()) { this.scene.events.emit(PERFECT_DODGE_EVENT, this.x, this.y); return; }
    player.takeDamage(Difficulty.damage(dmg), fromX, fromY);
  }

  private startPattern(player: Player): void {
    const phase = this.phase as BossPhase;
    const p = pickPattern(phase, this.lastPattern, this.summonCooldown <= 0, Math.random);
    this.pattern = p;
    this.lastPattern = p;
    this.patternStage = 'windup';
    this.struck = false;
    const T = BOSS_TUNING;
    switch (p) {
      case 'breath':
        this.patternTimer = T.breath.windupMs * Difficulty.t.windup;
        this.breathAngle = this.kaelAngle(player);
        SoundSystem.playEnemyWindup();
        break;
      case 'stomp':
        this.patternTimer = T.stomp.windupMs * Difficulty.t.windup;
        this.scene.tweens.add({ targets: this.sprite, scaleX: this.sprite.scaleX * 1.08, scaleY: this.sprite.scaleY * 1.12,
          duration: this.patternTimer * 0.8, yoyo: true, ease: 'Sine.easeOut' });
        SoundSystem.playEnemyWindup();
        break;
      case 'meteors': {
        this.patternTimer = T.meteors.castMs;
        const spots = meteorSpots(T.meteors.count[phase] || 5, player.x, player.y + PLAYER_FEET, Math.random);
        spots.forEach((s, i) => this.meteors.push({
          x: s.x, y: s.y, t: 0, rock: null, done: false,
          fallAt: (T.meteors.castMs + T.meteors.fallMs + i * T.meteors.staggerMs) * Difficulty.t.windup,
        }));
        SoundSystem.playBossRoar();
        break;
      }
      case 'summon': {
        this.patternTimer = T.summon.castMs;
        this.summonCooldown = T.summon.cooldownMs;
        const a = Math.random() * Math.PI * 2;
        const n = T.summon.count[phase] || 2;
        this.summonSpots = Array.from({ length: n }, (_, i) => (i * Math.PI * 2) / n).map(off => ({
          x: Phaser.Math.Clamp(player.x + Math.cos(a + off) * 150, 60, WORLD_WIDTH - 60),
          y: Phaser.Math.Clamp(player.y + Math.sin(a + off) * 120, 60, WORLD_HEIGHT - 60),
        }));
        this.sprite.setTint(0xc084fc);
        break;
      }
    }
  }

  private endPattern(): void {
    this.pattern = null;
    this.patternGap = BOSS_PATTERN_GAP_MS[this.phase as BossPhase];
    this.applyPhaseTint();
  }

  private updatePattern(player: Player, delta: number): void {
    this.patternTimer -= delta;
    const T = BOSS_TUNING;
    const fx = this.x, fy = this.y + BOSS_FEET;
    switch (this.pattern) {
      case 'breath': {
        if (this.patternStage === 'windup') {
          const total = T.breath.windupMs * Difficulty.t.windup;
          if (this.patternTimer > total * 0.5) this.breathAngle = this.kaelAngle(player);
          if (this.patternTimer <= 0) {
            this.patternStage = 'active';
            this.patternTimer = T.breath.activeMs;
            SoundSystem.playWhirlwind();
          }
        } else {
          this.breathFxTimer -= delta;
          if (this.breathFxTimer <= 0) { this.breathFxTimer = 45; this.flame(fx, fy - 14); }
          // from phase 2 the flame sweeps after Kael — keep moving or roll through
          if (this.phase >= 2) {
            const want = this.kaelAngle(player);
            let diff = want - this.breathAngle;
            while (diff > Math.PI) diff -= Math.PI * 2;
            while (diff < -Math.PI) diff += Math.PI * 2;
            const step = Phaser.Math.DegToRad(T.breath.sweepDegPerS) * (delta / 1000);
            this.breathAngle += Phaser.Math.Clamp(diff, -step, step);
          }
          if (!this.struck && inArc(fx, fy, this.breathAngle, T.breath.reach, T.breath.spread, player.x, player.y + PLAYER_FEET)) {
            this.struck = true;
            this.hurt(player, T.breath.dmg, fx, fy - PLAYER_FEET);
          }
          if (this.patternTimer <= 0) this.endPattern();
        }
        break;
      }
      case 'stomp':
        if (this.patternTimer <= 0) {
          // the slam: around him, then a shockwave rolls outwards
          SoundSystem.playSlam();
          this.scene.cameras.main.shake(220, 0.012);
          this.dust(fx, fy);
          const d = Phaser.Math.Distance.Between(fx, fy, player.x, player.y + PLAYER_FEET);
          if (d <= T.stomp.radius + HIT_TOLERANCE) this.hurt(player, T.stomp.dmg, fx, fy - PLAYER_FEET);
          this.wave = { x: fx, y: fy, t: 0, hit: d <= T.stomp.radius + HIT_TOLERANCE };
          this.endPattern();
        }
        break;
      case 'meteors':
        if (this.patternTimer <= 0) this.endPattern(); // they keep falling while he moves on
        break;
      case 'summon':
        if (this.patternTimer <= 0) {
          this.scene.events.emit(BOSS_SUMMON_EVENT, this.summonSpots);
          SoundSystem.playBossRoar();
          this.summonSpots = [];
          this.endPattern();
        }
        break;
    }
  }

  private updateMeteors(player: Player, delta: number): void {
    const T = BOSS_TUNING.meteors;
    for (let i = this.meteors.length - 1; i >= 0; i--) {
      const m = this.meteors[i];
      m.t += delta;
      // the rock becomes visible in the last stretch of its fall
      const fallMs = 420;
      if (!m.rock && m.t >= m.fallAt - fallMs && this.scene.textures.exists('particle-soft')) {
        m.rock = this.scene.add.image(m.x, m.y - 230, 'particle-soft').setTint(0xfb923c)
          .setBlendMode(Phaser.BlendModes.ADD).setScale(1.3).setDepth(m.y + 400);
        this.scene.tweens.add({ targets: m.rock, y: m.y, scale: 2.1, duration: Math.max(60, m.fallAt - m.t), ease: 'Quad.easeIn' });
      }
      if (!m.done && m.t >= m.fallAt) {
        m.done = true;
        if (m.rock) { this.scene.tweens.killTweensOf(m.rock); m.rock.destroy(); m.rock = null; }
        this.blast(m.x, m.y);
        if (Phaser.Math.Distance.Between(m.x, m.y, player.x, player.y + PLAYER_FEET) <= T.radius + HIT_TOLERANCE) {
          this.hurt(player, T.dmg, m.x, m.y - PLAYER_FEET);
        }
        this.meteors.splice(i, 1);
      }
    }
  }

  /** Phase 3: a handful of meteors keeps coming between the big patterns. */
  private updateDrizzle(player: Player, delta: number): void {
    if (this.phase < 3 || this.isTeleporting) return;
    this.drizzleTimer -= delta;
    if (this.drizzleTimer > 0) return;
    const T = BOSS_TUNING;
    this.drizzleTimer = T.drizzle.everyMs;
    const spots = meteorSpots(T.drizzle.count, player.x, player.y + PLAYER_FEET, Math.random);
    spots.forEach((s, i) => this.meteors.push({
      x: s.x, y: s.y, t: 0, rock: null, done: false,
      fallAt: (T.meteors.fallMs + i * T.meteors.staggerMs * 2) * Difficulty.t.windup,
    }));
  }

  private updateWave(player: Player, delta: number): void {
    const w = this.wave;
    if (!w) return;
    const T = BOSS_TUNING.stomp;
    w.t += delta;
    const r = T.radius + (T.waveTo - T.radius) * Math.min(1, w.t / T.waveMs);
    const d = Phaser.Math.Distance.Between(w.x, w.y, player.x, player.y + PLAYER_FEET);
    if (!w.hit && inWaveBand(r, d)) {
      w.hit = true;
      this.hurt(player, T.waveDmg, w.x, w.y - PLAYER_FEET);
    }
    if (w.t >= T.waveMs) this.wave = null;
  }

  /** Phase 3: void fire closes in from the arena's edge; outside it burns. */
  private updateVoidRing(player: Player, delta: number): void {
    if (this.ringElapsed < 0) return;
    this.ringElapsed += delta;
    const r = voidRingRadius(this.ringElapsed);
    const kx = player.x, ky = player.y + PLAYER_FEET;
    const d = Phaser.Math.Distance.Between(this.arenaX, this.arenaY, kx, ky);
    if (this.ringTick > 0) this.ringTick -= delta;
    if (d > r && this.ringTick <= 0) {
      this.ringTick = BOSS_TUNING.voidRing.tickMs;
      // pushed back inside (the source lies further out than Kael)
      const ox = kx + (kx - this.arenaX) * 0.2, oy = ky + (ky - this.arenaY) * 0.2;
      player.takeDamage(Difficulty.damage(BOSS_TUNING.voidRing.dmg), ox, oy - PLAYER_FEET);
    }
  }

  /** All ground markers, redrawn each frame. */
  private drawMarkers(): void {
    const g = this.tele;
    g.clear();
    const T = BOSS_TUNING;
    const fx = this.x, fy = this.y + BOSS_FEET;
    if (this.pattern === 'breath') {
      const half = Phaser.Math.DegToRad(T.breath.spread / 2);
      const a = this.breathAngle;
      if (this.patternStage === 'windup') {
        const total = T.breath.windupMs * Difficulty.t.windup;
        const t = Phaser.Math.Clamp(1 - this.patternTimer / total, 0, 1);
        g.fillStyle(0xdc2626, 0.18).slice(fx, fy, T.breath.reach, a - half, a + half, false).fillPath();
        g.fillStyle(0xdc2626, 0.3 + 0.2 * t).slice(fx, fy, T.breath.reach * t, a - half, a + half, false).fillPath();
        g.lineStyle(2.5, t > 0.75 ? 0xfecaca : 0xf87171, 0.75 + 0.25 * t)
          .beginPath().slice(fx, fy, T.breath.reach, a - half, a + half, false).strokePath();
      } else {
        const flick = 0.32 + Math.random() * 0.15;
        g.fillStyle(0xf97316, flick).slice(fx, fy, T.breath.reach, a - half, a + half, false).fillPath();
      }
    }
    if (this.pattern === 'stomp') {
      const total = T.stomp.windupMs * Difficulty.t.windup;
      const t = Phaser.Math.Clamp(1 - this.patternTimer / total, 0, 1);
      g.fillStyle(0xdc2626, 0.18).fillCircle(fx, fy, T.stomp.radius);
      g.fillStyle(0xdc2626, 0.3 + 0.2 * t).fillCircle(fx, fy, T.stomp.radius * t);
      g.lineStyle(2.5, t > 0.75 ? 0xfecaca : 0xf87171, 0.8).strokeCircle(fx, fy, T.stomp.radius);
      // where the shockwave will roll to
      g.lineStyle(1.5, 0xf87171, 0.25 + 0.3 * t).strokeCircle(fx, fy, T.stomp.waveTo);
    }
    if (this.wave) {
      const r = T.stomp.radius + (T.stomp.waveTo - T.stomp.radius) * Math.min(1, this.wave.t / T.stomp.waveMs);
      g.lineStyle(T.stomp.waveBand * 1.4, 0xfb923c, 0.55).strokeCircle(this.wave.x, this.wave.y, r);
      g.lineStyle(2, 0xfff7ed, 0.9).strokeCircle(this.wave.x, this.wave.y, r);
    }
    for (const m of this.meteors) {
      const t = Phaser.Math.Clamp(m.t / m.fallAt, 0, 1);
      g.fillStyle(0xdc2626, 0.16).fillCircle(m.x, m.y, T.meteors.radius);
      g.fillStyle(0xdc2626, 0.28 + 0.25 * t).fillCircle(m.x, m.y, T.meteors.radius * t);
      g.lineStyle(2, t > 0.75 ? 0xfecaca : 0xf87171, 0.8).strokeCircle(m.x, m.y, T.meteors.radius);
    }
    for (const s of this.summonSpots) {
      const t = Phaser.Math.Clamp(1 - this.patternTimer / T.summon.castMs, 0, 1);
      g.fillStyle(0x7e22ce, 0.25 + 0.25 * t).fillCircle(s.x, s.y, 10 + 16 * t);
      g.lineStyle(2, 0xc084fc, 0.85).strokeCircle(s.x, s.y, 26);
    }
    if (this.ringElapsed >= 0) {
      const r = voidRingRadius(this.ringElapsed);
      const pulse = 0.5 + 0.2 * Math.sin(this.scene.time.now * 0.006);
      // everything outside burns: a dark veil, a glowing band, a bright edge
      g.lineStyle(440, 0x1e0538, 0.42).strokeCircle(this.arenaX, this.arenaY, r + 220);
      g.lineStyle(46, 0x3b0764, 0.5).strokeCircle(this.arenaX, this.arenaY, r + 23);
      g.lineStyle(10, 0x7e22ce, pulse).strokeCircle(this.arenaX, this.arenaY, r + 5);
      g.lineStyle(2.5, 0xe9d5ff, 0.9).strokeCircle(this.arenaX, this.arenaY, r);
    }
  }

  // ─── small effects ───────────────────────────────────────────────────────

  private flame(x: number, y: number): void {
    if (!this.scene.textures.exists('particle-soft')) return;
    const T = BOSS_TUNING.breath;
    for (let i = 0; i < 2; i++) {
      const ang = this.breathAngle + Phaser.Math.FloatBetween(-0.5, 0.5) * Phaser.Math.DegToRad(T.spread);
      const d = Phaser.Math.FloatBetween(0.6, 1) * T.reach;
      const img = this.scene.add.image(x, y, 'particle-soft').setTint(i ? 0xfde047 : 0xf97316)
        .setBlendMode(Phaser.BlendModes.ADD).setScale(0.9).setDepth(y + 300);
      this.scene.tweens.add({ targets: img, x: x + Math.cos(ang) * d, y: y + Math.sin(ang) * d, scale: 2.4, alpha: 0,
        duration: 380, ease: 'Cubic.easeOut', onComplete: () => img.destroy() });
    }
  }

  private dust(x: number, y: number): void {
    if (!this.scene.textures.exists('particle-soft')) return;
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      const img = this.scene.add.image(x, y, 'particle-soft').setTint(0xd6d3d1).setAlpha(0.8).setScale(1.2).setDepth(y + 2);
      this.scene.tweens.add({ targets: img, x: x + Math.cos(a) * 70, y: y + Math.sin(a) * 45, alpha: 0, scale: 2.2,
        duration: 420, ease: 'Cubic.easeOut', onComplete: () => img.destroy() });
    }
  }

  private blast(x: number, y: number): void {
    SoundSystem.playProjectileHit();
    if (!this.scene.textures.exists('particle-soft')) return;
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2;
      const img = this.scene.add.image(x, y, 'particle-soft').setTint(i % 2 ? 0xf97316 : 0xfde047)
        .setBlendMode(Phaser.BlendModes.ADD).setScale(1.4).setDepth(y + 2);
      this.scene.tweens.add({ targets: img, x: x + Math.cos(a) * 34, y: y + Math.sin(a) * 24, alpha: 0, scale: 2.4,
        duration: 340, ease: 'Cubic.easeOut', onComplete: () => img.destroy() });
    }
    const scorch = this.scene.add.circle(x, y, BOSS_TUNING.meteors.radius * 0.8, 0x1c1917, 0.45).setDepth(0.45);
    this.scene.tweens.add({ targets: scorch, alpha: 0, delay: 600, duration: 900, onComplete: () => scorch.destroy() });
  }

  private doTeleport(): void {
    this.isTeleporting = true;
    this.setVisible(false);
    (this.body as Phaser.Physics.Arcade.Body).setVelocity(0, 0);

    this.scene.time.delayedCall(420, () => {
      if (!this.active || this.dying) { this.isTeleporting = false; return; }

      // Appear on opposite side of player from current boss position
      const angleFromPlayerToBoss = Math.atan2(this.y - this.lastPlayerY, this.x - this.lastPlayerX);
      const teleportAngle = angleFromPlayerToBoss + Math.PI;
      const newX = Phaser.Math.Clamp(
        this.lastPlayerX + Math.cos(teleportAngle) * 72,
        60, WORLD_WIDTH - 60
      );
      const newY = Phaser.Math.Clamp(
        this.lastPlayerY + Math.sin(teleportAngle) * 72,
        60, WORLD_HEIGHT - 60
      );

      this.setPosition(newX, newY);
      (this.body as Phaser.Physics.Arcade.Body).reset(newX, newY);
      this.setVisible(true);
      // Flash purple on appearance
      this.sprite.setTint(0xff00ff);
      this.scene.time.delayedCall(120, () => {
        if (this.active && !this.dying) this.applyPhaseTint();
      });
      this.isTeleporting = false;
      this.shootCooldown = 0; // fire immediately after teleport
    });
  }

  wantsShoot(): boolean {
    return !this.dying && !this.isTeleporting && !this.pattern && this.shootCooldown <= 0;
  }

  markShot(): void {
    this.shootCooldown = this.shootInterval;
  }

  getShootAngles(playerX: number, playerY: number): number[] {
    const base = Math.atan2(playerY - this.y, playerX - this.x) * (180 / Math.PI);
    if (this.phase >= 3) return [base - 40, base - 20, base, base + 20, base + 40];
    if (this.phase === 2) return [base - 25, base, base + 25];
    return [base];
  }

  emitHp(): void {
    this.scene.game.events.emit(GAME_EVENTS.BOSS_HP, { hp: this.hp, maxHp: this.maxHp, phase: this.phase });
  }

  takeDamage(amount: number, onDeath: (x: number, y: number) => void): boolean {
    if (!this.canBeHit()) return false;
    this.hp = Math.max(0, this.hp - amount);
    this.invulnTimer = BOSS_HIT_INVULN_MS;
    this.drawHpBar();

    // Hit flash
    this.sprite.setTint(0xffffff);
    (this.sprite as Phaser.GameObjects.Image & { setTintMode?: (m: number) => void })
      .setTintMode?.(1);
    this.scene.time.delayedCall(BOSS_FLASH_MS, () => {
      if (!this.active || this.dying) return;
      (this.sprite as Phaser.GameObjects.Image & { setTintMode?: (m: number) => void })
        .setTintMode?.(0);
      this.applyPhaseTint();
    });

    if (!this.phaseTriggered && this.hp <= Math.floor(this.maxHp * BOSS_PHASE2_AT)) {
      this.phaseTriggered = true;
      this.enterPhase2();
    }

    if (!this.phase3Triggered && this.hp > 0 && this.hp <= Math.floor(this.maxHp * BOSS_PHASE3_AT)) {
      this.phase3Triggered = true;
      this.enterPhase3();
    }

    // after the phase checks, so the HUD shows the new phase right away
    this.emitHp();

    if (this.hp <= 0) {
      this.die(onDeath);
      return true;
    }
    return false;
  }

  private enterPhase2(): void {
    this.phase = 2;
    this.speed = BOSS_SPEED_P2;
    this.shootInterval = 1500;
    if (this.usesRealArt) this.applyPhaseTint();
    else this.sprite.setTexture('boss-p2');
    this.nameLabel.setColor('#e879f9');
    this.drawHpBar();
    this.teleportTimer = this.teleportInterval;
    this.scene.game.events.emit('boss-phase-2', { x: this.x, y: this.y });
  }

  private enterPhase3(): void {
    this.phase = 3;
    this.ringElapsed = 0; // the void fire rises
    this.teleportInterval = 4000;
    this.shootInterval = 1200;
    this.drizzleTimer = 2500;
    this.applyPhaseTint();
    this.nameLabel.setColor('#a78bfa');
    this.scene.game.events.emit('boss-phase-3', {
      x: this.x, y: this.y,
      line: BOSS_PHASE3_LINE,
    });
  }

  /** Restores the tint belonging to the current phase (real-art boss only). */
  private applyPhaseTint(): void {
    // The painted art is already dark; phases add a growing violet void cast.
    if (!this.usesRealArt || this.phase <= 1) { this.sprite.clearTint(); return; }
    if (this.phase >= 3) this.sprite.setTint(0xa78bfa);
    else this.sprite.setTint(0xe9d5ff);
  }

  canBeHit(): boolean {
    return !this.dying && this.invulnTimer <= 0;
  }

  isDying(): boolean {
    return this.dying;
  }

  private clearAttacks(): void {
    this.pattern = null;
    this.wave = null;
    this.ringElapsed = -1;
    this.summonSpots = [];
    for (const m of this.meteors) if (m.rock) { this.scene?.tweens.killTweensOf(m.rock); m.rock.destroy(); }
    this.meteors = [];
    this.tele?.clear();
  }

  destroy(fromScene?: boolean): void {
    this.clearAttacks();
    this.tele?.destroy();
    super.destroy(fromScene);
  }

  private die(onDeath: (x: number, y: number) => void): void {
    this.dying = true;
    this.clearAttacks();
    this.scene.game.events.emit(GAME_EVENTS.BOSS_HP, { hp: 0, maxHp: this.maxHp, phase: this.phase });
    (this.body as Phaser.Physics.Arcade.Body).enable = false;
    const dx = this.x;
    const dy = this.y;
    this.scene.tweens.add({
      targets: this,
      alpha: 0,
      scaleX: 0.15,
      scaleY: 0.15,
      duration: 550,
      ease: 'Sine.easeIn',
      onComplete: () => {
        onDeath(dx, dy);
        this.destroy();
      },
    });
  }
}
