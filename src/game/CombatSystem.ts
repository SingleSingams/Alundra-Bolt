import * as Phaser from 'phaser';
import {
  COMBO_STEPS, CRIT_CHANCE_BASE, CRIT_MULT, FURY_MAX, FURY_PER_HIT, FURY_PER_FINISHER, FURY_PER_BOLT,
  FURY_DECAY_DELAY_MS, FURY_DECAY_PER_S, LIFE_ORB_CHANCE, LIFE_ORB_HEAL, LIFE_ORB_LIFETIME_MS,
  COMBAT_SKILLS, CombatSkillId, CombatState, GAME_EVENTS,
} from './constants';
import { Player } from './Player';
import { Enemy } from './Enemy';
import { Boss } from './Boss';
import { JuiceHelper } from './JuiceHelper';
import { SoundSystem } from './SoundSystem';
import { HapticSystem } from './HapticSystem';

/** What the combat system needs from the scene. */
export interface CombatHost {
  scene: Phaser.Scene;
  player: Player;
  juice: JuiceHelper;
  enemies(): Enemy[];
  boss(): Boss | null;
  /** current sword damage (base + upgrades + gear) */
  baseDamage(): number;
  /** extra crit chance from gear (0..1) */
  bonusCrit(): number;
  /** death callback for an enemy (wraps id/type bookkeeping) */
  killCallback(enemy: Enemy): (x: number, y: number) => void;
  bossKillCallback(): (x: number, y: number) => void;
  /** a melee/skill hit landed (kill combo, vampire, ...) */
  onHit(): void;
  /** fury bonus from gear (multiplier, 1 = base) */
  furyMult(): number;
}

interface LifeOrb { img: Phaser.GameObjects.Image; glow: Phaser.GameObjects.Image; born: number }

const SKILL_TUNING = {
  whirlwind: { ms: 900, tick: 150, radius: 82, dmg: 0.8 },
  charge: { ms: 230, speed: 640, radius: 34, dmg: 1.5, stun: 650 },
  slam: { radius: 104, dmg: 1.3, stun: 1300 },
};

/**
 * Diablo-style action layer on top of the sword: the 3-hit combo's damage,
 * crits, fury (built by hits, spent on the three skills), the skills
 * themselves and life orbs. MainScene routes melee hits here and calls
 * update() every frame.
 */
export class CombatSystem {
  private fury = 0;
  private sinceHit = 99999;
  private cooldowns: Record<CombatSkillId, number> = { whirlwind: 0, charge: 0, slam: 0 };
  /** hit-ids for skill pulses (never collide with sword swing ids) */
  private pulseId = 1_000_000;
  private whirlTimer = 0;
  private whirlTick = 0;
  private whirlBlades: Phaser.GameObjects.Image[] = [];
  private chargeHitId = -1;
  private bossHitId = -1;
  private orbs: LifeOrb[] = [];
  private stateAcc = 0;
  private lastStateKey = '';

  constructor(private host: CombatHost) {}

  getFury(): number { return this.fury; }

  // ─── hits ────────────────────────────────────────────────────────────────

  private roll(base: number): { amount: number; crit: boolean } {
    const crit = Math.random() < CRIT_CHANCE_BASE + this.host.bonusCrit();
    return { amount: Math.max(1, Math.round(base * (crit ? CRIT_MULT : 1))), crit };
  }

  private gainFury(n: number): void {
    this.fury = Math.min(FURY_MAX, this.fury + n * this.host.furyMult());
    this.sinceHit = 0;
  }

  /** Sword swing overlapping an enemy: one hit per swing, combo-scaled. */
  meleeHit(enemy: Enemy): void {
    const { player } = this.host;
    const swing = player.getSwingId();
    if (enemy.lastHitId === swing || !enemy.canBeHit()) return;
    enemy.lastHitId = swing;
    const stepIdx = player.getComboStep();
    const step = COMBO_STEPS[stepIdx];
    const finisher = stepIdx === 2;
    const { amount, crit } = this.roll(this.host.baseDamage() * step.dmg);
    if (!enemy.takeDamage(amount, this.host.killCallback(enemy), player.x, player.y, step.knock)) return;
    this.gainFury(finisher ? FURY_PER_FINISHER : FURY_PER_HIT);
    this.feedback(enemy.x, enemy.y, amount, crit, finisher);
    this.host.onHit();
  }

  meleeHitBoss(boss: Boss): void {
    const swing = this.host.player.getSwingId();
    if (this.bossHitId === swing || !boss.canBeHit()) return;
    this.bossHitId = swing;
    const stepIdx = this.host.player.getComboStep();
    const { amount, crit } = this.roll(this.host.baseDamage() * COMBO_STEPS[stepIdx].dmg);
    const died = boss.takeDamage(amount, this.host.bossKillCallback());
    this.gainFury(stepIdx === 2 ? FURY_PER_FINISHER : FURY_PER_HIT);
    if (!died) this.feedback(boss.x, boss.y - 12, amount, crit, stepIdx === 2);
  }

  /** A player bolt hit something: a little fury. */
  boltHit(): void { this.gainFury(FURY_PER_BOLT); }

  private feedback(x: number, y: number, amount: number, crit: boolean, heavy: boolean): void {
    const { juice, scene } = this.host;
    juice.showHitNumber(x, y - 10, amount, crit, heavy);
    juice.spawnParticleBurst(x, y, crit ? 0xfde047 : 0xef4444, crit ? 10 : 6, crit ? 64 : 46, 300);
    SoundSystem.playEnemyHit();
    HapticSystem.hit();
    if (crit) SoundSystem.playCrit();
    // hit-stop only where it sells weight (finisher, crits) — on every quick
    // slash it would make the combo stutter
    if (crit || heavy) {
      juice.triggerFreezeFrame(crit ? 60 : 40);
      scene.cameras.main.shake(heavy ? 140 : 90, heavy ? 0.006 : 0.004);
    }
  }

  /** Damage every enemy (and the boss) within `radius` of (x,y). */
  private areaHit(x: number, y: number, radius: number, mult: number, knock: number, stunMs: number, hitId: number): number {
    let hits = 0;
    for (const e of this.host.enemies()) {
      if (!e.active || e.isDying() || e.lastHitId === hitId) continue;
      if (Phaser.Math.Distance.Between(x, y, e.x, e.y) > radius) continue;
      e.lastHitId = hitId;
      const { amount, crit } = this.roll(this.host.baseDamage() * mult);
      if (e.takeDamage(amount, this.host.killCallback(e), x, y, knock, stunMs)) {
        hits++;
        this.feedback(e.x, e.y, amount, crit, false);
        this.host.onHit();
      }
    }
    const boss = this.host.boss();
    if (boss?.active && !boss.isDying() && this.bossHitId !== hitId
        && Phaser.Math.Distance.Between(x, y, boss.x, boss.y) < radius + 20 && boss.canBeHit()) {
      this.bossHitId = hitId;
      const { amount, crit } = this.roll(this.host.baseDamage() * mult);
      if (!boss.takeDamage(amount, this.host.bossKillCallback())) this.feedback(boss.x, boss.y - 12, amount, crit, false);
      hits++;
    }
    return hits;
  }

  // ─── skills ──────────────────────────────────────────────────────────────

  private trySkill(index: number): void {
    const skill = COMBAT_SKILLS[index];
    const { player, juice } = this.host;
    if (!skill || !player.canUseSkill()) return;
    if (this.cooldowns[skill.id] > 0) return;
    if (this.fury < skill.cost) {
      juice.showFloatingText(player.x, player.y - 40, 'Zu wenig Wut', '#fca5a5');
      return;
    }
    this.fury -= skill.cost;
    this.cooldowns[skill.id] = skill.cooldownMs;
    if (skill.id === 'whirlwind') this.startWhirlwind();
    else if (skill.id === 'charge') this.startCharge();
    else this.slam();
    this.pushState(true);
  }

  private startWhirlwind(): void {
    const { player, scene } = this.host;
    const t = SKILL_TUNING.whirlwind;
    player.startSpin(t.ms);
    this.whirlTimer = t.ms;
    this.whirlTick = 0;
    SoundSystem.playWhirlwind();
    if (!scene.textures.exists('slash-arc')) return;
    for (let i = 0; i < 2; i++) {
      const blade = scene.add.image(player.x, player.y - 14, 'slash-arc')
        .setBlendMode(Phaser.BlendModes.ADD).setScale(0.95).setAlpha(0.9).setRotation(i * Math.PI);
      if (i === 1) blade.setTint(0xfde68a);
      this.whirlBlades.push(blade);
    }
  }

  private updateWhirlwind(delta: number): void {
    if (this.whirlTimer <= 0) return;
    const { player } = this.host;
    this.whirlTimer -= delta;
    this.whirlTick -= delta;
    for (const b of this.whirlBlades) {
      b.setPosition(player.x, player.y - 14).setDepth(player.depth + 1);
      b.rotation += delta * 0.024;
    }
    if (this.whirlTick <= 0) {
      this.whirlTick = SKILL_TUNING.whirlwind.tick;
      this.areaHit(player.x, player.y, SKILL_TUNING.whirlwind.radius, SKILL_TUNING.whirlwind.dmg, 0.6, 250, this.pulseId++);
    }
    if (this.whirlTimer <= 0) {
      for (const b of this.whirlBlades) b.destroy();
      this.whirlBlades = [];
    }
  }

  private startCharge(): void {
    const { player, juice } = this.host;
    const t = SKILL_TUNING.charge;
    // charge at the nearest enemy in front/around (aim assist), else facing
    let angle = player.getFacingAngle();
    let best = 280;
    for (const e of this.host.enemies()) {
      if (!e.active || e.isDying()) continue;
      const d = Phaser.Math.Distance.Between(player.x, player.y, e.x, e.y);
      if (d < best) { best = d; angle = Math.atan2(e.y - player.y, e.x - player.x); }
    }
    this.chargeHitId = this.pulseId++;
    player.startCharge(angle, t.ms, t.speed);
    SoundSystem.playCharge();
    juice.spawnParticleBurst(player.x, player.y, 0xfef3c7, 8, 40, 300);
  }

  private updateCharge(): void {
    const { player, juice } = this.host;
    if (!player.isCharging()) return;
    const t = SKILL_TUNING.charge;
    juice.spawnParticleBurst(player.x, player.y + 6, 0xd6d3d1, 2, 14, 260);
    this.areaHit(player.x, player.y, t.radius, t.dmg, 1.8, t.stun, this.chargeHitId);
  }

  private slam(): void {
    const { player, scene, juice } = this.host;
    const t = SKILL_TUNING.slam;
    SoundSystem.playSlam();
    scene.cameras.main.shake(240, 0.012);
    // shockwave: a full-size ring scaled up from the feet (scale tweens are
    // reliable; tweening an Arc's radius is not)
    const ring = scene.add.circle(player.x, player.y + 8, t.radius, 0xfde68a, 0.12)
      .setStrokeStyle(5, 0xfde68a, 0.95).setScale(0.12, 0.08).setDepth(player.depth + 2);
    scene.tweens.add({ targets: ring, scaleX: 1, scaleY: 0.62, alpha: 0, duration: 420, ease: 'Cubic.easeOut', onComplete: () => ring.destroy() });
    juice.spawnParticleBurst(player.x, player.y + 8, 0xa8a29e, 16, t.radius, 450);
    this.areaHit(player.x, player.y, t.radius, t.dmg, 2.0, t.stun, this.pulseId++);
  }

  // ─── life orbs ───────────────────────────────────────────────────────────

  /** A kill may drop a life orb (`force` for elites/bosses). */
  onKill(x: number, y: number, force = false): void {
    if (!force && Math.random() > LIFE_ORB_CHANCE) return;
    const scene = this.host.scene;
    if (!scene.textures.exists('particle-soft')) return;
    const glow = scene.add.image(x, y, 'particle-soft').setTint(0xef4444).setBlendMode(Phaser.BlendModes.ADD).setScale(1.6).setAlpha(0.7);
    const img = scene.add.image(x, y, 'particle-soft').setTint(0xfecaca).setScale(0.7);
    glow.setDepth(y); img.setDepth(y + 1);
    this.orbs.push({ img, glow, born: scene.time.now });
  }

  private updateOrbs(time: number, delta: number): void {
    const { player, juice } = this.host;
    for (let i = this.orbs.length - 1; i >= 0; i--) {
      const o = this.orbs[i];
      const age = time - o.born;
      const d = Phaser.Math.Distance.Between(o.img.x, o.img.y, player.x, player.y);
      if (d < 90 && player.getHp() < player.getMaxHp()) {
        // drift towards Kael
        const k = Math.min(1, (delta / 1000) * 6);
        o.img.x += (player.x - o.img.x) * k; o.img.y += (player.y - 6 - o.img.y) * k;
      }
      const bob = Math.sin(age / 220) * 3;
      o.glow.setPosition(o.img.x, o.img.y + bob);
      o.img.setY(o.img.y).setDepth(o.img.y + 1);
      if (d < 22 && player.getHp() < player.getMaxHp()) {
        player.heal(LIFE_ORB_HEAL);
        juice.showDamageNumber(player.x, player.y - 24, LIFE_ORB_HEAL, true);
        juice.spawnParticleBurst(player.x, player.y - 8, 0xf87171, 8, 30, 360);
        SoundSystem.playOrb();
        o.img.destroy(); o.glow.destroy();
        this.orbs.splice(i, 1);
      } else if (age > LIFE_ORB_LIFETIME_MS) {
        o.img.destroy(); o.glow.destroy();
        this.orbs.splice(i, 1);
      } else if (age > LIFE_ORB_LIFETIME_MS - 3000) {
        o.img.setAlpha(Math.floor(age / 150) % 2 ? 0.4 : 1);
      }
    }
  }

  // ─── frame update ────────────────────────────────────────────────────────

  update(time: number, delta: number): void {
    for (const k of Object.keys(this.cooldowns) as CombatSkillId[]) {
      if (this.cooldowns[k] > 0) this.cooldowns[k] = Math.max(0, this.cooldowns[k] - delta);
    }
    this.sinceHit += delta;
    if (this.sinceHit > FURY_DECAY_DELAY_MS && this.fury > 0) {
      this.fury = Math.max(0, this.fury - (FURY_DECAY_PER_S * delta) / 1000);
    }
    const press = this.host.player.takeSkillPress();
    if (press !== null) this.trySkill(press);
    this.updateWhirlwind(delta);
    this.updateCharge();
    this.updateOrbs(time, delta);
    this.stateAcc += delta;
    if (this.stateAcc >= 100) { this.stateAcc = 0; this.pushState(false); }
  }

  /** HUD + skill buttons: fury and cooldowns (only when something changed). */
  private pushState(force: boolean): void {
    const state: CombatState = {
      fury: Math.round(this.fury),
      skills: COMBAT_SKILLS.map(s => ({
        id: s.id,
        cdLeft: Math.ceil(this.cooldowns[s.id] / 100) * 100,
        cdTotal: s.cooldownMs,
        affordable: this.fury >= s.cost,
      })),
    };
    const key = JSON.stringify(state);
    if (!force && key === this.lastStateKey) return;
    this.lastStateKey = key;
    this.host.scene.game.events.emit(GAME_EVENTS.COMBAT_STATE, state);
  }

  /** Zone change: orbs and whirling blades belong to the old zone. */
  clearZone(): void {
    for (const o of this.orbs) { o.img.destroy(); o.glow.destroy(); }
    this.orbs = [];
    for (const b of this.whirlBlades) b.destroy();
    this.whirlBlades = [];
    this.whirlTimer = 0;
  }
}
