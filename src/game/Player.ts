import * as Phaser from 'phaser';
import {
  PLAYER_SPEED,
  PLAYER_HIT_INVULN_MS,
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
  COMBO_STEPS,
  COMBO_WINDOW_MS,
  ATTACK_ZONE_WIDTH,
  ATTACK_ZONE_HEIGHT,
  ATTACK_OFFSET,
  ZoneId,
  HeroView,
  HeroAttackView,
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
  skill1: Phaser.Input.Keyboard.Key;
  skill2: Phaser.Input.Keyboard.Key;
  skill3: Phaser.Input.Keyboard.Key;
}

const DIRECTION_ANGLES: Record<FacingDirection, number> = {
  n: -90, ne: -45, e: 0, se: 45,
  s: 90, sw: 135, w: 180, nw: -135,
};

const KNIGHT_SCALE = 0.26; // 216px-tall painted pose → ~56px on screen
/** Local y of the knight's feet (= bottom of the physics body). The sprite is
 *  anchored there so it stands ON its shadow instead of hovering above it. */
const FEET_Y = 20;
/** Movement easing time constants (ms): run-up and stopping. */
const ACCEL_TAU_MS = 55;
const DECEL_TAU_MS = 45;
/** One stride pose of the 6.5fps walk anim (= one foot contact), in ms. */
const STEP_MS = 154;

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
  /** Windläufer aspect: shorter dodge cooldown */
  private dodgeCooldownMult = 1;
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
  /** Gear armor: share of each hit absorbed (0..0.6), rounded by chance. */
  private damageReduction = 0;

  private dashPressedThisFrame = false;

  // ── combo & skills ──
  /** step of the current/last swing (0,1 quick; 2 finisher), -1 = fresh */
  private comboStep = -1;
  private comboWindow = 0;
  private swingId = 0;
  private attackSpeedMult = 1;
  private skillPressedThisFrame: number | null = null;
  private chargeTimer = 0;
  private chargeVX = 0;
  private chargeVY = 0;
  private spinTimer = 0;

  /** World angle (deg) to the nearest enemy in melee range, set per frame by
   *  the scene; an attack press snaps the swing towards it. */
  private meleeSnapAngleDeg: number | null = null;

  // Procedural movement feel (the sheet's walk/attack frames are off-centre,
  // so all motion is sold via transforms on the stable frame 0).
  private walkCycle = 0;
  private lastContact = -1;
  private attackLungeX = 0;
  private attackLungeY = 0;

  // Cached per-frame key states — JustDown consumes the flag on first call,
  // so we read it exactly once per key per frame and share the result.
  private jumpPressedThisFrame = false;
  private attackPressedThisFrame = false;
  private shootPressedThisFrame = false;

  constructor(scene: Phaser.Scene, x: number, y: number) {
    super(scene, x, y);

    this.shadow = scene.add.image(0, FEET_Y, 'shadow-actor').setScale(1.1, 0.5);
    this.sprite = scene.add.sprite(0, FEET_Y, 'knight', 0).setScale(KNIGHT_SCALE);
    this.sprite.setOrigin(0.5, 0.875); // feet line of the 256px-high pose frame
    this.sprite.play(this.animKey('idle'));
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
      skill1: kb.addKey(Phaser.Input.Keyboard.KeyCodes.ONE),
      skill2: kb.addKey(Phaser.Input.Keyboard.KeyCodes.TWO),
      skill3: kb.addKey(Phaser.Input.Keyboard.KeyCodes.THREE),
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
    const k = this.keys;
    this.skillPressedThisFrame =
      Phaser.Input.Keyboard.JustDown(k.skill1) ? 0
      : Phaser.Input.Keyboard.JustDown(k.skill2) ? 1
      : Phaser.Input.Keyboard.JustDown(k.skill3) ? 2
      : VirtualInput.skillJustDown();
    if (this.spinTimer > 0) this.spinTimer = Math.max(0, this.spinTimer - delta);

    if (this.dodgeCooldown > 0) this.dodgeCooldown = Math.max(0, this.dodgeCooldown - delta);
    if (this.attackBufferTimer > 0) this.attackBufferTimer = Math.max(0, this.attackBufferTimer - delta);
    if (this.knockTimer > 0) this.knockTimer = Math.max(0, this.knockTimer - delta);

    if (this.dialogActive || this.frozen) {
      this.skillPressedThisFrame = null;
      this.chargeTimer = 0;
      this.spinTimer = 0;
      const body = this.body as Phaser.Physics.Arcade.Body;
      body.setVelocity(0, 0);
      this.updateSpritePosition();
      this.updateInvincibility(delta);
      // Still consume latched virtual presses — otherwise the first tap
      // after a dialog closes replays a press from inside the dialog.
      VirtualInput.endFrame();
      return;
    }

    // Sturmangriff: a straight dash through the enemies (i-frames).
    if (this.chargeTimer > 0) {
      this.chargeTimer = Math.max(0, this.chargeTimer - delta);
      (this.body as Phaser.Physics.Arcade.Body).setVelocity(this.chargeVX, this.chargeVY);
      this.updateSpritePosition();
      this.updateInvincibility(delta);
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
      this.handleMovement(delta);
    }
    this.handleJump();
    this.handleAttack(delta);
    if (this.shootCooldown > 0) this.shootCooldown = Math.max(0, this.shootCooldown - delta);
    this.updateSpritePosition();
    this.updateInvincibility(delta);
    this.updateBob(delta);
    this.updateAttackZonePosition();
    this.updateAnimation();
    if (this.spinTimer > 0) {
      // Wirbelwind: the painted knight whirls (mirror flips) with the blades
      this.sprite.setFlipX(Math.floor(this.spinTimer / 85) % 2 === 0);
    }
    VirtualInput.endFrame();
  }

  /** Which painted view fits the facing: back when heading up, front when
   *  heading straight down, the true profile for left/right and the 3/4
   *  view (half towards the camera) for the downward diagonals. */
  private heroView(): HeroView {
    switch (this.lastDirection) {
      case 'n': case 'ne': case 'nw': return 'back';
      case 's': return 'front';
      case 'e': case 'w':
        return this.scene.anims.exists('knight-walk-profile') ? 'profile' : 'side';
      default: return 'side';
    }
  }

  /** Strike view: away from the camera when attacking upwards, towards it
   *  when attacking downwards, the side profile for left/right. */
  private attackView(): HeroAttackView {
    switch (this.lastDirection) {
      case 'n': case 'ne': case 'nw': return 'back';
      case 's': case 'se': case 'sw': return 'front';
      default: return 'profile';
    }
  }

  /** Per-view walk/idle anim, falling back to the old pose sheet. */
  private animKey(kind: 'walk' | 'idle'): string {
    const key = `knight-${kind}-${this.heroView()}`;
    return this.scene.anims.exists(key) ? key : `knight-${kind}`;
  }

  private updateAnimation(): void {
    // Flip horizontally based on horizontal facing. Only the side/profile
    // cycles and the slash pose are mirrored; front/back views are symmetric
    // enough and mirroring them would swap the sword hand.
    const goingLeft = this.lastDirection === 'w' || this.lastDirection === 'nw' || this.lastDirection === 'sw';
    const goingRight = this.lastDirection === 'e' || this.lastDirection === 'ne' || this.lastDirection === 'se';
    const view = this.heroView();
    if (this.isAttacking || view === 'side' || view === 'profile' || !this.scene.anims.exists('knight-walk-side')) {
      if (goingLeft) this.sprite.setFlipX(true);
      else if (goingRight) this.sprite.setFlipX(false);
    } else {
      this.sprite.setFlipX(false);
    }

    if (this.isAttacking) return; // attack anim plays itself out

    const moving = this.facing !== 'idle';
    const anims = this.sprite.anims;
    const current = anims?.currentAnim;
    const want = this.animKey(moving ? 'walk' : 'idle');
    if (current?.key === want) return;
    // Turning while walking keeps the stride phase, so the feet don't skip.
    const wasWalking = !!current && current.key.startsWith('knight-walk');
    const phase = wasWalking && anims.currentFrame ? current.frames.indexOf(anims.currentFrame) : 0;
    this.sprite.play({ key: want, startFrame: moving && wasWalking ? Math.max(0, phase) : 0 });
  }

  /** 8 equal 45° sectors centered on the compass directions. */
  private static facingFromAngle(angleRad: number): Direction {
    const sectors: Direction[] = ['e', 'se', 's', 'sw', 'w', 'nw', 'n', 'ne'];
    const idx = Math.round(angleRad / (Math.PI / 4)) & 7;
    return sectors[(idx + 8) % 8];
  }

  private handleMovement(delta: number): void {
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

    // Ease towards the wanted velocity instead of snapping to it: a short
    // run-up and a soft stop read as a body with weight, not a sliding cursor.
    const spd = PLAYER_SPEED * this.speedMult * mag * (this.spinTimer > 0 ? 0.75 : 1);
    const tx = mag > 0 ? mx * spd : 0;
    const ty = mag > 0 ? my * spd : 0;
    const tau = mag > 0 ? ACCEL_TAU_MS : DECEL_TAU_MS;
    const k = 1 - Math.exp(-delta / tau);
    let vx = body.velocity.x + (tx - body.velocity.x) * k;
    let vy = body.velocity.y + (ty - body.velocity.y) * k;
    if (mag === 0 && Math.hypot(vx, vy) < 8) { vx = 0; vy = 0; }
    body.setVelocity(vx, vy);

    if (mag > 0) {
      this.facing = Player.facingFromAngle(Math.atan2(my, mx));
      this.lastDirection = this.facing as FacingDirection;
      this.drawDirectionIndicator(this.facing);
    } else if (vx === 0 && vy === 0) {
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
    if (!this.isAttacking && this.comboWindow > 0) {
      this.comboWindow = Math.max(0, this.comboWindow - delta);
      if (this.comboWindow === 0) this.comboStep = -1;
    }
    if (this.spinTimer > 0) { this.attackBufferTimer = 0; return; }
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
    // 3-hit combo: quick, quick, heavy finisher
    this.comboStep = this.comboStep >= 0 && this.comboStep < 2 && this.comboWindow > 0 ? this.comboStep + 1 : 0;
    this.comboWindow = 0;
    const step = COMBO_STEPS[this.comboStep];
    this.swingId++;
    this.isAttacking = true;
    this.attackTimer = step.duration / this.attackSpeedMult;
    this.attackCooldown = step.cooldown / this.attackSpeedMult;

    const body = this.attackZone.body as Phaser.Physics.Arcade.Body;
    const zw = ATTACK_ZONE_WIDTH * step.zoneScale, zh = ATTACK_ZONE_HEIGHT * step.zoneScale;
    this.attackZone.setSize(zw, zh);
    body.setSize(zw, zh);
    body.enable = true;
    this.updateAttackZonePosition();
    this.drawSlashEffect(this.comboStep === 2);

    // Real attack frames (WP3 re-anchored them bottom-centre; the old
    // off-centre frames were what made the knight appear to double) plus a
    // punchy lunge towards the strike and a squash.
    // Painted strike in the attack direction (falls back to the old pose).
    const strike = `knight-attack-${this.attackView()}`;
    if (this.scene.anims.exists(strike)) this.sprite.play(strike);
    else if (this.scene.anims.exists('knight-attack')) this.sprite.play('knight-attack');
    // the painted strike spans ATTACK_DURATION: play it at the swing's pace
    if (this.sprite.anims) this.sprite.anims.timeScale = ATTACK_DURATION / this.attackTimer;
    const angle = Phaser.Math.DegToRad(DIRECTION_ANGLES[this.lastDirection]);
    this.scene.tweens.killTweensOf(this.sprite);
    this.scene.tweens.killTweensOf(this);
    this.attackLungeX = 0;
    this.attackLungeY = 0;
    this.scene.tweens.add({
      targets: this,
      attackLungeX: Math.cos(angle) * (this.comboStep === 2 ? 15 : 7),
      attackLungeY: Math.sin(angle) * (this.comboStep === 2 ? 15 : 7),
      duration: this.attackTimer * 0.45,
      yoyo: true,
      ease: 'Sine.easeOut',
      onComplete: () => { this.attackLungeX = 0; this.attackLungeY = 0; },
    });
    this.scene.tweens.add({
      targets: this.sprite,
      scaleX: KNIGHT_SCALE * 1.05,
      scaleY: KNIGHT_SCALE * 0.97,
      duration: 80,
      yoyo: true,
      ease: 'Sine.easeOut',
      onComplete: () => { this.sprite.setScale(KNIGHT_SCALE); },
    });

    this.scene.game.events.emit(GAME_EVENTS.PLAYER_ATTACK, this.lastDirection);
  }

  private endAttack(): void {
    this.isAttacking = false;
    // after the finisher the combo starts over; else the next press continues it
    if (this.comboStep >= 2) this.comboStep = -1;
    this.comboWindow = COMBO_WINDOW_MS;
    if (this.sprite.anims) this.sprite.anims.timeScale = 1;
    const body = this.attackZone.body as Phaser.Physics.Arcade.Body;
    body.enable = false;
    this.slashGfx.clear();
    this.sprite.setScale(KNIGHT_SCALE);
    this.sprite.angle = 0;
    this.attackLungeX = 0;
    this.attackLungeY = 0;
    this.sprite.play(this.animKey('idle'));
  }

  private updateAttackZonePosition(): void {
    if (!this.isAttacking) return;
    const angle = Phaser.Math.DegToRad(DIRECTION_ANGLES[this.lastDirection]);
    const ox = Math.cos(angle) * ATTACK_OFFSET;
    const oy = Math.sin(angle) * ATTACK_OFFSET;
    this.attackZone.setPosition(this.x + ox, this.y + oy);
  }

  /** Crescent swoosh texture (generated once): bright core, golden glow. */
  private static ensureSlashTexture(scene: Phaser.Scene): void {
    if (scene.textures.exists('slash-arc')) return;
    const g = scene.add.graphics();
    const C = 64, R = 44, N = 36;
    const from = -1.15, to = 1.15;
    const pass = (color: number, alpha: number, widthMul: number) => {
      for (let i = 0; i < N; i++) {
        const t0 = i / N, t1 = (i + 1) / N;
        const w = Math.sin(Math.PI * (t0 + t1) / 2) * 16 * widthMul + 0.5;
        g.lineStyle(w, color, alpha * (0.35 + 0.65 * t1));
        g.beginPath();
        g.arc(C, C, R, from + (to - from) * t0, from + (to - from) * t1, false);
        g.strokePath();
      }
    };
    pass(0xfbbf24, 0.35, 1.9);
    pass(0xfef3c7, 0.8, 1.0);
    pass(0xffffff, 1, 0.45);
    g.generateTexture('slash-arc', 128, 128);
    g.destroy();
  }

  private drawSlashEffect(finisher = false): void {
    Player.ensureSlashTexture(this.scene);
    const angle = Phaser.Math.DegToRad(DIRECTION_ANGLES[this.lastDirection]);
    // alternate the sweep direction between the quick slashes
    const dir = this.comboStep === 1 ? -1 : 1;
    const t = Math.max(120, this.attackTimer);
    // centred on the knight's chest, sweeping through the strike direction
    const arc = this.scene.add.image(this.x, this.y + FEET_Y - 26, 'slash-arc')
      .setBlendMode(Phaser.BlendModes.ADD)
      .setScale(finisher ? 0.62 : 0.5)
      .setRotation(angle - 0.7 * dir)
      .setFlipY(dir < 0)
      .setDepth(this.depth + 1);
    if (finisher) arc.setTint(0xfde68a);
    this.scene.tweens.add({
      targets: arc,
      rotation: angle + 0.35 * dir,
      scale: finisher ? 1.05 : 0.78,
      duration: t * 0.6,
      ease: 'Cubic.easeOut',
    });
    this.scene.tweens.add({
      targets: arc,
      alpha: 0,
      delay: t * 0.3,
      duration: t * 0.7,
      onComplete: () => arc.destroy(),
    });
  }

  // ── combo / skill API (used by CombatSystem) ──

  /** Id of the current swing: each swing hits an enemy at most once. */
  getSwingId(): number { return this.swingId; }
  /** Step of the swing in progress (0,1 quick slashes, 2 the finisher). */
  getComboStep(): number { return Math.max(0, this.comboStep); }
  /** Skill button/key pressed this frame (0..2), read once by the scene. */
  takeSkillPress(): number | null {
    const s = this.skillPressedThisFrame;
    this.skillPressedThisFrame = null;
    return s;
  }
  setDamageReduction(r: number): void { this.damageReduction = Math.max(0, Math.min(0.6, r)); }
  /** Gear's attack speed (1 = base). */
  setAttackSpeedMult(m: number): void { this.attackSpeedMult = Math.max(0.5, m); }
  /** Facing as a world angle (rad). */
  getFacingAngle(): number { return Phaser.Math.DegToRad(DIRECTION_ANGLES[this.lastDirection] ?? 90); }
  isCharging(): boolean { return this.chargeTimer > 0; }
  isSpinning(): boolean { return this.spinTimer > 0; }
  /** Busy with a dodge, charge or dialog: no skill may start. */
  canUseSkill(): boolean { return !this.dialogActive && !this.frozen && !this.isJumping && this.chargeTimer <= 0 && this.spinTimer <= 0; }

  /** Sturmangriff: dash along `angle` for `ms` at `speed` px/s, invulnerable. */
  startCharge(angle: number, ms: number, speed: number): void {
    if (this.isAttacking) this.endAttack();
    this.lastDirection = Player.facingFromAngle(angle) as FacingDirection;
    this.chargeVX = Math.cos(angle) * speed;
    this.chargeVY = Math.sin(angle) * speed;
    this.chargeTimer = ms;
    this.invincibleTimer = Math.max(this.invincibleTimer, ms + 80);
    const lean = Math.cos(angle) >= 0 ? 14 : -14;
    this.sprite.setFlipX(Math.cos(angle) < 0);
    this.scene.tweens.add({ targets: this.sprite, angle: lean, duration: ms / 2, yoyo: true, ease: 'Sine.easeOut',
      onComplete: () => { this.sprite.angle = 0; } });
  }

  /** Wirbelwind: spin for `ms` (still walking, a bit slower). */
  startSpin(ms: number): void {
    if (this.isAttacking) this.endAttack();
    this.spinTimer = ms;
  }

  /** Turn to face a world angle (used when the bow auto-aims). */
  faceTowards(angleDeg: number): void {
    this.lastDirection = Player.facingFromAngle(Phaser.Math.DegToRad(angleDeg)) as FacingDirection;
  }

  /** Dodge roll: a short directional burst with full i-frames and a spin. */
  private startDodge(): void {
    this.isJumping = true;
    this.dodgeCooldown = (this.dodgeSkilled ? DODGE_COOLDOWN_SKILLED : DODGE_COOLDOWN) * this.dodgeCooldownMult;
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
    // Feet-anchored sprite: a forward dive-lean (not a full spin, which
    // would orbit the body around its feet).
    const lean = this.dodgeDirX >= 0 ? 24 : -24;
    this.jumpTween?.stop();
    this.sprite.angle = 0;
    this.jumpTween = this.scene.tweens.add({
      targets: this.sprite,
      angle: lean,
      duration: DODGE_DURATION / 2,
      yoyo: true,
      ease: 'Sine.easeOut',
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

  /** Gear can speed up the roll's recovery (1 = normal). */
  setDodgeCooldownMult(mult: number): void {
    this.dodgeCooldownMult = Math.max(0.3, Math.min(1, mult));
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
    this.sprite.y = FEET_Y + this.jumpOffset + this.attackLungeY;

    const jumpProgress = Math.min(1, Math.abs(this.jumpOffset) / 14);
    // More pronounced shadow — shrinks more and fades more during jump
    this.shadow.setScale((1 - jumpProgress * 0.5) * 1.1, (1 - jumpProgress * 0.45) * 0.5);
    this.shadow.setAlpha(1 - jumpProgress * 0.5);

    this.directionIndicator.y = this.jumpOffset;
  }

  private updateBob(delta: number): void {
    const body = this.body as Phaser.Physics.Arcade.Body;
    const speed = Math.hypot(body.velocity.x, body.velocity.y);
    const moving = speed > 1 && !this.frozen;

    if (moving && !this.isJumping) {
      // Anim speed follows the actual speed (analog stick, run-up, stop), so
      // the feet never skate.
      const pace = Phaser.Math.Clamp(speed / PLAYER_SPEED, 0.45, 1.4);
      if (this.sprite.anims && !this.isAttacking) this.sprite.anims.timeScale = pace;
      if (!this.isAttacking) {
        this.sprite.setScale(KNIGHT_SCALE);
        this.sprite.angle = 0;
      }
      const anims = this.sprite.anims;
      const cycle = anims?.currentAnim;
      if (cycle && cycle.key.startsWith('knight-walk-') && anims.currentFrame) {
        // Real painted cycle: the bob is in the frames. Dust on each of the
        // two foot contacts per cycle.
        const half = Math.floor(cycle.frames.indexOf(anims.currentFrame) / (cycle.frames.length / 2));
        if (half !== this.lastContact) {
          this.lastContact = half;
          this.puffStepDust();
        }
        this.shadow.setScale(1.1, 0.5);
      } else {
        // Fallback (old two-pose sheet): procedural rise between contacts.
        this.walkCycle += (delta * pace * Math.PI) / STEP_MS;
        const lift = Math.abs(Math.sin(this.walkCycle));
        this.sprite.y -= lift * 1.8;
        const contact = Math.floor(this.walkCycle / Math.PI);
        if (contact !== this.lastContact) {
          this.lastContact = contact;
          this.puffStepDust();
        }
        this.shadow.setScale(1.1 - lift * 0.06, 0.5 - lift * 0.025);
      }
    } else {
      if (this.sprite.anims && !this.isAttacking) this.sprite.anims.timeScale = 1;
      this.walkCycle = 0;
      this.lastContact = -1;
      if (!this.isAttacking) {
        this.sprite.angle = 0;
        this.sprite.setScale(KNIGHT_SCALE);
      }
    }
  }

  private puffStepDust(): void {
    if (!this.scene.textures.exists('particle-soft')) return;
    const p = this.scene.add.image(
      this.x + Phaser.Math.Between(-5, 5),
      this.y + FEET_Y - 2,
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
    if (this.damageReduction > 0) {
      const reduced = amount * (1 - this.damageReduction);
      amount = Math.floor(reduced) + (Math.random() < reduced % 1 ? 1 : 0);
      if (amount <= 0) {
        // the armor took it all: a short grace and a metallic glint
        this.invincibleTimer = 450;
        this.sprite.setTint(0xe0f2fe);
        this.scene.time.delayedCall(90, () => this.sprite.clearTint());
        this.scene.game.events.emit(GAME_EVENTS.PLAYER_DAMAGED, { x: this.x, y: this.y, amount: 0 });
        return;
      }
    }
    this.hp = Math.max(0, this.hp - amount);
    this.invincibleTimer = PLAYER_HIT_INVULN_MS;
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
    // casting recoil: a short push back + squash so the shot has weight
    const a = Phaser.Math.DegToRad(DIRECTION_ANGLES[this.lastDirection]);
    this.attackLungeX = -Math.cos(a) * 4;
    this.attackLungeY = -Math.sin(a) * 4;
    this.scene.tweens.add({
      targets: this, attackLungeX: 0, attackLungeY: 0, duration: 140, ease: 'Sine.easeOut',
    });
    if (this.scene.textures.exists('particle-soft')) {
      const flash = this.scene.add.image(this.x + Math.cos(a) * 14, this.y - 6 + Math.sin(a) * 8, 'particle-soft')
        .setTint(0xbae6fd).setBlendMode(Phaser.BlendModes.ADD).setScale(1.3).setDepth(this.depth + 1);
      this.scene.tweens.add({ targets: flash, alpha: 0, scale: 0.4, duration: 180, onComplete: () => flash.destroy() });
    }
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
        this.sprite.play(this.animKey('idle'));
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
