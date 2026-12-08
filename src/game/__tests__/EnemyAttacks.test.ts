import { describe, it, expect } from 'vitest';
import {
  ENEMY_ATTACKS, inAttackArea, strikeDamage, circleCentre, MAX_ATTACKERS, RANGER_AIM_MS,
  INTERRUPT_STUN_MS, HIT_TOLERANCE,
} from '../EnemyAttacks';
import { COMBO_STEPS, DODGE_DURATION, DODGE_COOLDOWN, ENEMY_SCALE_BY_ZONE } from '../constants';

const MELEE_TYPES = ['basic', 'shielder', 'speedrunner', 'wolf', 'crab', 'guardian', 'dragon', 'dragon-red'];

describe('telegraphed enemy attacks', () => {
  it('every melee type has a strike, archers aim instead', () => {
    for (const t of MELEE_TYPES) expect(ENEMY_ATTACKS[t], t).toBeDefined();
    expect(ENEMY_ATTACKS.ranger).toBeUndefined();
    expect(RANGER_AIM_MS).toBeGreaterThanOrEqual(400);
  });

  it('every wind-up is long enough to react to and roll through', () => {
    for (const [t, d] of Object.entries(ENEMY_ATTACKS)) {
      // a human reacts in ~250 ms; the roll lasts DODGE_DURATION
      expect(d.windupMs, t).toBeGreaterThanOrEqual(380);
      // after a strike the roll is ready again before the next wind-up ends
      expect(d.cooldownMs[0] + d.windupMs, t).toBeGreaterThan(DODGE_COOLDOWN);
      expect(d.recoverMs, t).toBeGreaterThanOrEqual(DODGE_DURATION);
      expect(d.cooldownMs[0]).toBeLessThanOrEqual(d.cooldownMs[1]);
      expect(d.trackFor).toBeGreaterThanOrEqual(0);
      expect(d.trackFor).toBeLessThan(1);
    }
  });

  it('a strike starts only where it can actually reach Kael', () => {
    for (const [t, d] of Object.entries(ENEMY_ATTACKS)) {
      // Kael at trigger distance straight ahead is inside the marked area
      expect(inAttackArea(d, 0, 0, 0, d.trigger, 0), t).toBe(true);
    }
  });

  it('arcs hit in front, not behind or beside', () => {
    const d = ENEMY_ATTACKS.basic;
    expect(inAttackArea(d, 0, 0, 0, 40, 0)).toBe(true);
    expect(inAttackArea(d, 0, 0, 0, -40, 0)).toBe(false);
    expect(inAttackArea(d, 0, 0, 0, 0, 45)).toBe(false); // 90° off a 120° slash
    expect(inAttackArea(d, 0, 0, 0, d.reach + HIT_TOLERANCE + 2, 0)).toBe(false);
    // right on top of the attacker always counts
    expect(inAttackArea(d, 0, 0, 0, -5, 3)).toBe(true);
    // the angle wraps around ±π
    expect(inAttackArea(d, 0, 0, Math.PI, -40, 1)).toBe(true);
  });

  it('a smash lands ahead of the orc; a slam surrounds the guardian', () => {
    const smash = ENEMY_ATTACKS.shielder;
    const c = circleCentre(smash, 0, 0, Math.PI / 2);
    expect(c.x).toBeCloseTo(0);
    expect(c.y).toBeCloseTo(smash.offset!);
    expect(inAttackArea(smash, 0, 0, Math.PI / 2, 0, 50)).toBe(true);
    expect(inAttackArea(smash, 0, 0, Math.PI / 2, 0, -40)).toBe(false);
    const slam = ENEMY_ATTACKS.guardian;
    expect(inAttackArea(slam, 0, 0, 0, -60, -40)).toBe(true);
    expect(inAttackArea(slam, 0, 0, 0, slam.reach + 20, 0)).toBe(false);
  });

  it('a lunge covers its lane only — a step aside is safe', () => {
    const d = ENEMY_ATTACKS.wolf;
    expect(d.dashSpeed).toBeGreaterThan(0);
    expect(inAttackArea(d, 0, 0, 0, 120, 0)).toBe(true);
    expect(inAttackArea(d, 0, 0, 0, 120, d.spread / 2 + HIT_TOLERANCE + 4)).toBe(false);
    expect(inAttackArea(d, 0, 0, 0, d.reach + 30, 0)).toBe(false);
  });

  it('strikes hurt more than the old touch, and more in harder zones', () => {
    for (const [t, d] of Object.entries(ENEMY_ATTACKS)) {
      expect(strikeDamage(d, 1), t).toBeGreaterThanOrEqual(1);
    }
    const g = ENEMY_ATTACKS.basic;
    expect(strikeDamage(g, ENEMY_SCALE_BY_ZONE.dungeon_interior.contactDamage))
      .toBeGreaterThan(strikeDamage(g, ENEMY_SCALE_BY_ZONE.grasslands.contactDamage));
  });

  it('light combo slashes never break a wind-up; skills do', () => {
    // CombatSystem passes no stun for sword slashes; skills pass ≥ 300 ms
    for (const step of COMBO_STEPS) expect(step.knock).toBeLessThan(2);
    expect(INTERRUPT_STUN_MS).toBeGreaterThan(0);
    expect(MAX_ATTACKERS).toBeGreaterThanOrEqual(1);
  });
});
