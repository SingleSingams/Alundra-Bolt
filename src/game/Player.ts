import * as Phaser from 'phaser';
import {
  PLAYER_SPEED,
  DODGE_DURATION,
  DODGE_SPEED,
  DODGE_COOLDOWN,
  DODGE_COOLDOWN_SKILLED,
  DODGE_SPEED_SKILLED,
  PLAYER_PUSHBACK_SPEED,
  PLAYER_PUSHBACK_MS,
  ATTACK_BUFFER_MS,
  BOW_COOLDOWN,
  MAX_HP,
  WORLD_WIDTH,
  WORLD_HEIGHT,
  GAME_EVENTS,
  ATTACK_DURATION,
  ATTACK_COOLDOWN,
  ATTACK_ZONE_WIDTH,
  ATTACK_ZONE_HEIGHT,
  ATTACK_OFFSET,
  ZoneId,
} from './constants';
import { VirtualInput } from './VirtualInput';

export type Direction = 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w' | 'nw' | 'idle';
export type FacingDirection = Exclude<Direction, 'idle'>;

interface InputKeys {
  up: Phaser.Input.Keyboard.Key;
  down: Phaser.Input.Keyboard.Key;
  left: Phaser.Input.Keyboard.Key;
  right: Phaser.Input.Keyboard.Key;
  jumpZ: Phaser.Input.Keyboard.Key;
  upW: Phaser.Input.Keyboard.Key;
  downS: Phaser.Input.Keyboard.Key;
  leftA: Phaser.Input.Keyboard.Key;
  rightD: Phaser.Input.Keyboard.Key;
  spaceJump: Phaser.Input.Keyboard.Key;
  attackX: Phaser.Input.Keyboard.Key;
  shootY: Phaser.Input.Keyboard.Key;
  dashShift: Phaser.Input.Keyboard.Key;
}

const DIRECTION_ANGLES: Record<FacingDirection, number> = {
  n: -90, ne: -45, e: 0, se: 45,
  s: 90, sw: 135, w: 180, nw: -135,
};

const KNIGHT_SCALE = 0.26; // 256px frame → ~67px visual (HD art wants size)

export class Player extends Phaser.GameObjects.Container {
  private shadow: Phaser.GameObjects.Image;
  private sprite: Phaser.GameObjects.Sprite;
  private directionIndicator: Phaser.GameObjects.Graphics;
  private dustParticles: Phaser.GameObjects.Graphics;
  private slashGfx: Phaser.GameObjects.Graphics;
  private attackZone!: Phaser.GameObjects.Zone;

  private keys!: InputKeys;
  private isJumping = false; // during a dodge roll (kept name: HUD events reuse jump/land)
  private jumpTween: Phaser.Tweens.Tween | null = null;
  private jumpOffset = 0;
  private dodgeDirX = 0;
  private dodgeDirY = 1;
  private dodgeCooldown = 0;
  private dodgeSkilled = false;
  private knockTimer = 0;
  private knockVX = 0;
  private knockVY = 0;
  private attackBufferTimer = 0;
  private facing: Direction = 'idle';
  private lastDirection: FacingDirection = 's';
  private hp: number = MAX_HP;
  private maxHp: number = MAX_HP;
  private invincibleTimer = 0;
  private isAttacking = false;
  private attackCooldown = 0;
  private attackTimer = 0;
  private shootCooldown = 0;
  private nearChest = false;
  private dialogActive = false;
  private interactCooldown = 0;
  private frozen = false;
  private shieldCharges = 0;

  private speedMult = 1.0;

  private dashPressedThisFrame = false;

  /** World angle (deg) to the nearest enemy in melee range, set per frame by
   *  the scene; an attack press snaps the swing towards it. */
  private meleeSnapAngleDeg: number | null = null;

  // Procedural movement feel (the sheet's walk/attack frames are off-centre,
  // so all motion is sold via transforms on the stable frame 0).
  private walkCycle = 0;
  private stepDustTimer = 0;
  private attackLungeX = 0;
  private attackLungeY = 0;

  // Cached per-frame key states — JustDown consumes the flag on first call,
  // so we read it exactly once per key per frame and share the result.
  private jumpPressedThisFrame = false;
  private attackPressedThisFrame = false;
  private shootPressedThisFrame = false;

  constructor(scene: Phaser.Scene, x: number, y: number) {
    super(scene, x, y);

    this.shadow = scene.add.image(0, 18, 'shadow').setAlpha(0.7).setScale(0.9, 0.42);
    this.sprite = scene.add.sprite(0, 0, 'knight', 0).setScale(KNIGHT_SCALE);
    this.sprite.play('knight-idle');
    this.directionIndicator = scene.add.graphics();
    this.dustParticles = scene.add.graphics();
    this.slashGfx = scene.add.graphics();

    this.add([this.shadow, this.dustParticles, this.sprite, this.directionIndicator, this.slashGfx]);

    this.setupInput(scene);
    this.drawDirectionIndicator('s');

    scene.add.existing(this);
    scene.physics.add.existing(this);

    const body = this.body as Phaser.Physics.Arcade.Body;
    body.setSize(20, 16);
    body.setOffset(-10, 4);
    body.setCollideWorldBounds(true);
    body.setBoundsRectangle(new Phaser.Geom.Rectangle(0, 0, WORLD_WIDTH, WORLD_HEIGHT));

    this.attackZone = scene.add.zone(x, y, ATTACK_ZONE_WIDTH, ATTACK_ZONE_HEIGHT);
    scene.physics.add.existing(this.attackZone);
    const zoneBody = this.attackZone.body as Phaser.Physics.Arcade.Body;
    zoneBody.setAllowGravity(false);
    zoneBody.setImmovable(true);
    zoneBody.enable = false;
  }

  private setupInput(scene: Phaser.Scene): void {
    const kb = scene.input.keyboard!;
    this.keys = {
      up: kb.addKey(Phaser.Input.Keyboard.KeyCodes.UP),
      down: kb.addKey(Phaser.Input.Keyboard.KeyCodes.DOWN),
      left: kb.addKey(Phaser.Input.Keyboard.KeyCodes.LEFT),
      right: kb.addKey(Phaser.Input.Keyboard.KeyCodes.RIGHT),
      jumpZ: kb.addKey(Phaser.Input.Keyboard.KeyCodes.Z),
      upW: kb.addKey(Phaser.Input.Keyboard.KeyCodes.W),
      downS: kb.addKey(Phaser.Input.Keyboard.KeyCodes.S),
      leftA: kb.addKey(Phaser.Input.Keyboard.KeyCodes.A),
      rightD: kb.addKey(Phaser.Input.Keyboard.KeyCodes.D),
      spaceJump: kb.addKey(Phaser.Input.Keyboard.KeyCodes.SPACE),
      attackX: kb.addKey(Phaser.Input.Keyboard.KeyCodes.X),
      shootY: kb.addKey(Phaser.Input.Keyboard.KeyCodes.Y),
      dashShift: kb.addKey(Phaser.Input.Keyboard.KeyCodes.SHIFT),
    };
  }

  private drawDirectionIndicator(_dir: Direction): void {
    // Direction triangle hidden — the knight sprite's facing/flip shows direction.
  }

  update(delta: number): void {
    if (this.interactCooldown > 0) this.interactCooldown = Math.max(0, this.interactCooldown - delta);
    // Read JustDown once per frame (keyboard + virtual input).
    this.jumpPressedThisFrame =
      Phaser.Input.Keyboard.JustDown(this.keys.jumpZ) ||
      Phaser.Input.Keyboard.JustDown(this.keys.spaceJump) ||
      VirtualInput.isJumpJustDown();
    this.attackPressedThisFrame =
      Phaser.Input.Keyboard.JustDown(this.keys.attackX) ||
      VirtualInput.isAttackJustDown();
    this.shootPressedThisFrame =
      Phaser.Input.Keyboard.JustDown(this.keys.shootY) ||
      VirtualInput.isShootJustDown();
    this.dashPressedThisFrame =
      Phaser.Input.Keyboard.JustDown(this.keys.dashShift);

    if (this.dodgeCooldown > 0) this.dodgeCooldown = Math.max(0, this.dodgeCooldown - delta);
    if (this.attackBufferTimer > 0) this.attackBufferTimer = Math.max(0, this.attackBufferTimer - delta);
    if (this.knockTimer > 0) this.knockTimer = Math.max(0, this.knockTimer - delta);

    if (this.dialogActive || this.frozen) {
      const body = this.body as Phaser.Physics.Arcade.Body;
      body.setVelocity(0, 0);
      this.updateSpritePosition();
      this.updateInvincibility(delta);
      // Still consume latched virtual presses — otherwise the first tap
      // after a dialog closes replays a press from inside the dialog.
      VirtualInput.endFrame();
      return;
    }

    // Dodge roll: fixed-direction burst with i-frames; movement is locked.
    if (this.isJumping) {
      const spd = this.dodgeSkilled ? DODGE_SPEED_SKILLED : DODGE_SPEED;
      (this.body as Phaser.Physics.Arcade.Body).setVelocity(this.dodgeDirX * spd, this.dodgeDirY * spd);
      this.updateSpritePosition();
      this.updateInvincibility(delta);
      this.updateAttackZonePosition();
      VirtualInput.endFrame();
      return;
    }

    // Knockback from damage overrides steering briefly.
    if (this.knockTimer > 0) {
      (this.body as Phaser.Physics.Arcade.Body).setVelocity(this.knockVX, this.knockVY);
    } else {
      this.handleMovement();
    }
    this.handleJump();
    this.handleAttack(delta);
    if (this.shootCooldown > 0) this.shootCooldown = Math.max(0, this.shootCooldown - delta);
    this.updateSpritePosition();
    this.updateInvincibility(delta);
    this.updateBob(delta);
    this.updateAttackZonePosition();
    this.updateAnimation();
    VirtualInput.endFrame();
  }

  private updateAnimation(): void {
    // Flip horizontally based on horizontal facing
    const goingLeft = this.lastDirection === 'w' || this.lastDirection === 'nw' || this.lastDirection === 'sw';
    const goingRight = this.lastDirection === 'e' || this.lastDirection === 'ne' || this.lastDirection === 'se';
    if (goingLeft) this.sprite.setFlipX(true);
    else if (goingRight) this.sprite.setFlipX(false);

    if (this.isAttacking) return; // attack anim plays itself out

    const moving = this.facing !== 'idle';
    const currentAnim = this.sprite.anims?.currentAnim?.key;

    if (moving && currentAnim !== 'knight-walk') {
      this.sprite.play('knight-walk');
    } else if (!moving && currentAnim !== 'knight-idle') {
      this.sprite.play('knight-idle');
    }
  }

  /** 8 equal 45° sectors centered on the compass directions. */
  private static facingFromAngle(angleRad: number): Direction {
    const sectors: Direction[] = ['e', 'se', 's', 'sw', 'w', 'nw', 'n', 'ne'];
    const idx = Math.round(angleRad / (Math.PI / 4)) & 7;
    return sectors[(idx + 8) % 8];
  }

  private handleMovement(): void {
    const body = this.body as Phaser.Physics.Arcade.Body;
    const { up, down, left, right, upW, downS, leftA, rightD } = this.keys;

    // Keyboard: digital vector
    let mx = (left.isDown || leftA.isDown ? -1 : 0) + (right.isDown || rightD.isDown ? 1 : 0);
    let my = (up.isDown || upW.isDown ? -1 : 0) + (down.isDown || downS.isDown ? 1 : 0);
    let mag = Math.hypot(mx, my);
    if (mag > 0) {
      mx /= mag; my /= mag; mag = 1;
    }

    // Virtual joystick: analog vector wins when active (magnitude = speed)
    const jx = VirtualInput.moveX;
    const jy = VirtualInput.moveY;
    const jmag = Math.min(1, Math.hypot(jx, jy));
    if (jmag > 0.001) {
      const jlen = Math.hypot(jx, jy);
      mx = jx / jlen;
      my = jy / jlen;
      mag = jmag;
    }

    if (mag > 0) {
      const spd = PLAYER_SPEED * this.speedMult * mag;
      body.setVelocity(mx * spd, my * spd);
      this.facing = Player.facingFromAngle(Math.atan2(my, mx));
      this.lastDirection = this.facing as FacingDirection;
      this.drawDirectionIndicator(this.facing);
    } else {
      body.setVelocity(0, 0);
      this.facing = 'idle';
    }
  }

  private handleJump(): void {
    // Z/Space rolls only when not next to something interactable (there the
    // same key talks/opens/gathers); Shift always rolls.
    const wantsRoll =
      (this.jumpPressedThisFrame && !this.nearChest) || this.dashPressedThisFrame;
    if (wantsRoll && !this.isJumping && this.dodgeCooldown <= 0) {
      this.startDodge();
    }
  }

  private handleAttack(delta: number): void {
    if (this.attackCooldown > 0) {
      this.attackCooldown = Math.max(0, this.attackCooldown - delta);
    }
    if (this.isAttacking) {
      this.attackTimer -= delta;
      if (this.attackTimer <= 0) {
        this.endAttack();
      }
    }

    // Input buffering: a press during cooldown is remembered for a moment,
    // so mashing on a phone never drops the follow-up swing.
    if (this.attackPressedThisFrame) {
      this.attackBufferTimer = ATTACK_BUFFER_MS;
    }
    if (this.attackBufferTimer > 0 && !this.isAttacking && this.attackCooldown <= 0) {
      this.attackBufferTimer = 0;
      this.startAttack();
    }
  }

  setMeleeSnapAngle(deg: number | null): void {
    this.meleeSnapAngleDeg = deg;
  }

  private startAttack(): void {
    // Melee aim assist: an 8-way facing almost never lines up with a moving
    // enemy on a touch screen — snap the swing to the nearest target.
    if (this.meleeSnapAngleDeg !== null) {
      this.lastDirection = Player.facingFromAngle(
        Phaser.Math.DegToRad(this.meleeSnapAngleDeg),
      ) as FacingDirection;
    }
    this.isAttacking = true;
    this.attackTimer = ATTACK_DURATION;
    this.attackCooldown = ATTACK_COOLDOWN;

    const body = this.attackZone.body as Phaser.Physics.Arcade.Body;
    body.enable = true;
    this.updateAttackZonePosition();
    this.drawSlashEffect();

    // Real attack frames (WP3 re-anchored them bottom-centre; the old
    // off-centre frames were what made the knight appear to double) plus a
    // punchy lunge towards the strike and a squash.
    if (this.scene.anims.exists('knight-attack')) this.sprite.play('knight-attack');
    const angle = Phaser.Math.DegToRad(DIRECTION_ANGLES[this.lastDirection]);
    this.scene.tweens.killTweensOf(this.sprite);
    this.scene.tweens.killTweensOf(this);
    this.attackLungeX = 0;
    this.attackLungeY = 0;
    this.scene.tweens.add({
      targets: this,
      attackLungeX: Math.cos(angle) * 9,
      attackLungeY: Math.sin(angle) * 9,
      duration: ATTACK_DURATION * 0.4,
      yoyo: true,
      ease: 'Sine.easeOut',
      onComplete: () => { this.attackLungeX = 0; this.attackLungeY = 0; },
    });
    this.scene.tweens.add({
      targets: this.sprite,
      scaleX: KNIGHT_SCALE * 1.12,
      scaleY: KNIGHT_SCALE * 0.92,
      duration: 80,
      yoyo: true,
      ease: 'Sine.easeOut',
      onComplete: () => { this.sprite.setScale(KNIGHT_SCALE); },
    });

    this.scene.game.events.emit(GAME_EVENTS.PLAYER_ATTACK, this.lastDirection);
  }

  private endAttack(): void {
    this.isAttacking = false;
    const body = this.attackZone.body as Phaser.Physics.Arcade.Body;
    body.enable = false;
    this.slashGfx.clear();
    this.sprite.setScale(KNIGHT_SCALE);
    this.sprite.angle = 0;
    this.attackLungeX = 0;
    this.attackLungeY = 0;
    this.sprite.play('knight-idle');
  }

  private updateAttackZonePosition(): void {
    if (!this.isAttacking) return;
    const angle = Phaser.Math.DegToRad(DIRECTION_ANGLES[this.lastDirection]);
    const ox = Math.cos(angle) * ATTACK_OFFSET;
    const oy = Math.sin(angle) * ATTACK_OFFSET;
    this.attackZone.setPosition(this.x + ox, this.y + oy);
  }

  private drawSlashEffect(): void {
    this.slashGfx.clear();
    const angle = Phaser.Math.DegToRad(DIRECTION_ANGLES[this.lastDirection]);
    const cx = Math.cos(angle) * ATTACK_OFFSET;
    const cy = Math.sin(angle) * ATTACK_OFFSET;

    // Bright arc
    this.slashGfx.lineStyle(4, 0xffffff, 1);
    this.slashGfx.beginPath();
    this.slashGfx.arc(cx, cy, 14, angle - Math.PI * 0.45, angle + Math.PI * 0.45, false);
    this.slashGfx.strokePath();

    // Soft glow fill
    this.slashGfx.fillStyle(0xfef9c3, 0.4);
    this.slashGfx.fillCircle(cx, cy, 11);

    this.scene.tweens.add({
      targets: this.slashGfx,
      alpha: 0,
      duration: ATTACK_DURATION,
      onComplete: () => {
        this.slashGfx.clear();
        this.slashGfx.setAlpha(1);
      },
    });
  }

  /** Dodge roll: a short directional burst with full i-frames and a spin. */
  private startDodge(): void {
    this.isJumping = true;
    this.dodgeCooldown = this.dodgeSkilled ? DODGE_COOLDOWN_SKILLED : DODGE_COOLDOWN;
    this.invincibleTimer = Math.max(this.invincibleTimer, DODGE_DURATION);
    this.scene.game.events.emit(GAME_EVENTS.PLAYER_JUMP);

    // Roll along current movement, falling back to the facing direction.
    const body = this.body as Phaser.Physics.Arcade.Body;
    let dx = body.velocity.x;
    let dy = body.velocity.y;
    if (Math.hypot(dx, dy) < 1) {
      const angle = Phaser.Math.DegToRad(DIRECTION_ANGLES[this.lastDirection] ?? 90);
      dx = Math.cos(angle);
      dy = Math.sin(angle);
    }
    const len = Math.hypot(dx, dy) || 1;
    this.dodgeDirX = dx / len;
    this.dodgeDirY = dy / len;

    // Visual: full spin + small hop; flips with travel direction.
    const spin = this.dodgeDirX >= 0 ? 360 : -360;
    this.jumpTween?.stop();
    this.sprite.angle = 0;
    this.jumpTween = this.scene.tweens.add({
      targets: this.sprite,
      angle: spin,
      duration: DODGE_DURATION,
      ease: 'Sine.easeInOut',
    });
    this.scene.tweens.add({
      targets: this,
      jumpOffset: -14,
      duration: DODGE_DURATION / 2,
      yoyo: true,
      ease: 'Sine.easeOut',
    });
    this.scene.time.delayedCall(DODGE_DURATION, () => {
      this.isJumping = false;
      this.jumpOffset = 0;
      this.sprite.angle = 0;
      this.scene.game.events.emit(GAME_EVENTS.PLAYER_LAND);
      this.spawnLandDust();
    });
  }

  /** Marks the dodge as upgraded by the 'dash' skill. */
  setDodgeSkilled(value: boolean): void {
    this.dodgeSkilled = value;
  }

  private spawnLandDust(): void {
    this.dustParticles.clear();
    for (let i = 0; i < 6; i++) {
      const angle = (Math.PI * 2 * i) / 6 + Phaser.Math.FloatBetween(-0.2, 0.2);
      const dist = Phaser.Math.FloatBetween(6, 14);
      this.dustParticles.fillStyle(0xd6d3d1, 0.75);
      this.dustParticles.fillRect(
        Math.cos(angle) * dist - 2,
        10 + Math.sin(angle) * 4 - 2,
        4, 4
      );
    }
    this.scene.time.delayedCall(200, () => this.dustParticles.clear());
  }

  private updateSpritePosition(): void {
    this.sprite.x = this.attackLungeX;
    this.sprite.y = this.jumpOffset + this.attackLungeY;

    const jumpProgress = Math.min(1, Math.abs(this.jumpOffset) / 14);
    // More pronounced shadow — shrinks more and fades more during jump
    this.shadow.setScale((1 - jumpProgress * 0.6) * 0.9, (1 - jumpProgress * 0.55) * 0.42);
    this.shadow.setAlpha(0.7 - jumpProgress * 0.5);

    this.directionIndicator.y = this.jumpOffset;
  }

  private updateBob(delta: number): void {
    const body = this.body as Phaser.Physics.Arcade.Body;
    const moving = (body.velocity.x !== 0 || body.velocity.y !== 0) && !this.frozen;

    if (moving && !this.isJumping) {
      // Little hops + a slight lean — reads as footsteps without needing
      // (broken) walk frames.
      this.walkCycle += delta * 0.014 * this.speedMult;
      this.sprite.y -= Math.abs(Math.sin(this.walkCycle)) * 2.4;
      if (!this.isAttacking) {
        this.sprite.angle = Math.sin(this.walkCycle) * 2.6;
      }
      this.stepDustTimer -= delta;
      if (this.stepDustTimer <= 0) {
        this.stepDustTimer = 250;
        this.puffStepDust();
      }
    } else {
      this.walkCycle = 0;
      this.stepDustTimer = 0;
      if (!this.isAttacking) this.sprite.angle = 0;
    }
  }

  private puffStepDust(): void {
    if (!this.scene.textures.exists('particle-soft')) return;
    const p = this.scene.add.image(
      this.x + Phaser.Math.Between(-5, 5),
      this.y + 16,
      'particle-soft',
    );
    p.setTint(0xc9bb98);
    p.setAlpha(0.45);
    p.setScale(0.5);
    p.setDepth(this.depth - 0.2);
    this.scene.tweens.add({
      targets: p,
      alpha: 0,
      scale: 1.1,
      y: p.y - 5,
      duration: 340,
      ease: 'Sine.easeOut',
      onComplete: () => p.destroy(),
    });
  }

  private updateInvincibility(delta: number): void {
    if (this.invincibleTimer > 0) {
      this.invincibleTimer -= delta;
      this.sprite.setAlpha(Math.round(this.invincibleTimer / 80) % 2 === 0 ? 0.4 : 1);
      if (this.invincibleTimer <= 0) {
        this.sprite.setAlpha(1);
      }
    }
  }

  takeDamage(rawAmount: number, fromX?: number, fromY?: number): void {
    if (this.invincibleTimer > 0) return;
    let amount = rawAmount;
    if (this.shieldCharges > 0) {
      this.shieldCharges--;
      this.scene.game.events.emit(GAME_EVENTS.SHIELD_BLOCK, { x: this.x, y: this.y });
      this.scene.game.events.emit(GAME_EVENTS.SHIELD_CHANGE, this.shieldCharges);
      this.invincibleTimer = 700;
      return;
    }
    this.hp = Math.max(0, this.hp - amount);
    this.invincibleTimer = 1500;
    // Pushback away from the damage source: enemies can no longer sit on
    // the player and re-hit on every i-frame expiry.
    if (fromX !== undefined && fromY !== undefined) {
      const dx = this.x - fromX;
      const dy = this.y - fromY;
      const len = Math.hypot(dx, dy) || 1;
      this.knockVX = (dx / len) * PLAYER_PUSHBACK_SPEED;
      this.knockVY = (dy / len) * PLAYER_PUSHBACK_SPEED;
      this.knockTimer = PLAYER_PUSHBACK_MS;
    }
    this.emitHp();
    this.scene.game.events.emit(GAME_EVENTS.PLAYER_DAMAGED, { x: this.x, y: this.y, amount });
    this.scene.cameras.main.shake(250, 0.008);
    if (this.hp <= 0) {
      this.frozen = true;
      this.scene.game.events.emit(GAME_EVENTS.GAME_OVER);
    }
  }

  addShield(): void {
    this.shieldCharges++;
    this.scene.game.events.emit(GAME_EVENTS.SHIELD_CHANGE, this.shieldCharges);
  }

  getShieldCharges(): number {
    return this.shieldCharges;
  }

  wantsShoot(): boolean {
    return !this.dialogActive && !this.frozen && this.shootPressedThisFrame && this.shootCooldown <= 0;
  }

  markShot(): void {
    this.shootCooldown = BOW_COOLDOWN;
  }

  heal(amount: number): void {
    this.hp = Math.min(this.maxHp, this.hp + amount);
    this.emitHp();
  }

  private emitHp(): void {
    this.scene.game.events.emit(GAME_EVENTS.HP_CHANGE, { hp: this.hp, maxHp: this.maxHp });
  }

  setZone(_zone: ZoneId): void {
    // Bob multiplier removed — walk animation handles movement feel per zone.
  }

  getHp(): number {
    return this.hp;
  }

  setHp(value: number): void {
    this.hp = Math.max(0, Math.min(this.maxHp, value));
    this.emitHp();
  }

  getMaxHp(): number {
    return this.maxHp;
  }

  /** Sets max HP (hp_up skill / save load); current HP is clamped, never raised. */
  setMaxHp(value: number): void {
    this.maxHp = Math.max(2, value);
    this.hp = Math.min(this.hp, this.maxHp);
    this.emitHp();
  }

  /** Absolute speed multiplier (idempotent — for applySkillEffects on load). */
  setSpeedMult(mult: number): void {
    this.speedMult = mult;
  }

  /** Restores shield charges from a save. */
  setShieldCharges(n: number): void {
    this.shieldCharges = Math.max(0, n);
    this.scene.game.events.emit(GAME_EVENTS.SHIELD_CHANGE, this.shieldCharges);
  }

  isInAir(): boolean {
    return this.isJumping;
  }

  getFacing(): Direction {
    return this.facing;
  }

  getLastDirection(): FacingDirection {
    return this.lastDirection;
  }

  getAttackZone(): Phaser.GameObjects.Zone {
    return this.attackZone;
  }

  setNearInteractable(value: boolean): void {
    this.nearChest = value;
  }

  setDialogActive(value: boolean): void {
    if (this.dialogActive && !value) {
      // The key that closed the dialog is still "just pressed" for Phaser this
      // frame — without a cooldown it would immediately re-open the next dialog.
      this.interactCooldown = 300;
    }
    this.dialogActive = value;
    if (value) {
      const body = this.body as Phaser.Physics.Arcade.Body;
      body.setVelocity(0, 0);
      if (this.isAttacking) {
        this.isAttacking = false;
        const zoneBody = this.attackZone.body as Phaser.Physics.Arcade.Body;
        zoneBody.enable = false;
        this.slashGfx.clear();
        this.sprite.setScale(KNIGHT_SCALE);
        this.sprite.play('knight-idle');
      }
    }
  }

  applySpeedBoost(mult: number): void {
    this.speedMult *= mult;
  }

  wantsDash(): boolean {
    return false; // legacy hook — the dodge roll replaced the dash skill
  }

  setFrozen(value: boolean): void {
    this.frozen = value;
    if (value) {
      const body = this.body as Phaser.Physics.Arcade.Body;
      body.setVelocity(0, 0);
    }
  }

  isDialogActive(): boolean {
    return this.dialogActive;
  }

  wantsInteract(): boolean {
    if (this.dialogActive || this.frozen || this.interactCooldown > 0) return false;
    return this.jumpPressedThisFrame;
  }
}
