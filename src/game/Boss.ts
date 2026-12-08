import * as Phaser from 'phaser';
import { GAME_EVENTS, WORLD_WIDTH, WORLD_HEIGHT, BOSS_PHASE2_AT, BOSS_PHASE3_AT, bossMaxHp } from './constants';
import { Difficulty } from './Difficulty';
import { BOSS_PHASE3_LINE } from './StoryScript';

const BOSS_SPEED_P1 = 58;
const BOSS_SPEED_P2 = 108;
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
  private shootInterval = 2600;
  private isTeleporting = false;
  private teleportTimer = 0;
  private teleportInterval = 7000;
  private lastPlayerX = 0;
  private lastPlayerY = 0;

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
    this.nameLabel = scene.add.text(0, -43, 'VOID TYRANT', {
      fontFamily: 'ui-monospace, monospace',
      fontSize: '7px',
      color: '#f87171',
      stroke: '#000000',
      strokeThickness: 2,
      resolution: 2,
    }).setOrigin(0.5, 0);

    this.add([this.shadow, this.sprite, this.hpBar, this.nameLabel]);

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

  update(playerX: number, playerY: number, delta: number): void {
    if (this.dying) return;
    this.lastPlayerX = playerX;
    this.lastPlayerY = playerY;
    // Source art faces left: turn towards the player.
    if (this.usesRealArt) (this.sprite as Phaser.GameObjects.Sprite).setFlipX(playerX > this.x);

    if (this.invulnTimer > 0) {
      this.invulnTimer = Math.max(0, this.invulnTimer - delta);
    }

    if (!this.isTeleporting) {
      const body = this.body as Phaser.Physics.Arcade.Body;
      const dx = playerX - this.x;
      const dy = playerY - this.y;
      const len = Math.sqrt(dx * dx + dy * dy);
      if (len > 1) {
        body.setVelocity((dx / len) * this.speed, (dy / len) * this.speed);
      }
    }

    this.shootCooldown = Math.max(0, this.shootCooldown - delta);
    if (this.phase >= 2) {
      if (!this.isTeleporting) {
        this.teleportTimer = Math.max(0, this.teleportTimer - delta);
        if (this.teleportTimer <= 0) {
          this.teleportTimer = this.teleportInterval;
          this.doTeleport();
        }
      }
    }

    this.setDepth(this.y + 1);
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
    return !this.dying && !this.isTeleporting && this.shootCooldown <= 0;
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
    this.emitHp();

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

    if (this.hp <= 0) {
      this.die(onDeath);
      return true;
    }
    return false;
  }

  private enterPhase2(): void {
    this.phase = 2;
    this.speed = BOSS_SPEED_P2;
    this.shootInterval = 1800;
    if (this.usesRealArt) this.applyPhaseTint();
    else this.sprite.setTexture('boss-p2');
    this.nameLabel.setColor('#e879f9');
    this.drawHpBar();
    this.teleportTimer = this.teleportInterval;
    this.scene.game.events.emit('boss-phase-2', { x: this.x, y: this.y });
  }

  private enterPhase3(): void {
    this.phase = 3;
    this.teleportInterval = 4000;
    this.shootInterval = 1500;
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

  private die(onDeath: (x: number, y: number) => void): void {
    this.dying = true;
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
