import { describe, it, expect } from 'vitest';
import {
  ENEMY_SCALE_BY_ZONE,
  ENEMY_MAX_HP,
  ATTACK_DAMAGE,
  ZONES,
  ZoneId,
} from '../constants';

// Enemies scale with the ZONE (C2): leveling up makes the game easier, and
// each zone is a readable difficulty step.

const ZONE_ORDER: ZoneId[] = ['grasslands', 'forest', 'dungeon', 'dungeon_interior', 'boss_room'];

describe('ENEMY_SCALE_BY_ZONE', () => {
  it('covers every zone', () => {
    for (const zone of Object.keys(ZONES) as ZoneId[]) {
      expect(ENEMY_SCALE_BY_ZONE[zone]).toBeDefined();
    }
  });

  it('starts at 1.0 HP multiplier in the grasslands', () => {
    expect(ENEMY_SCALE_BY_ZONE.grasslands.hpMult).toBe(1);
  });

  it('grasslands contact damage is gentle (half a heart)', () => {
    expect(ENEMY_SCALE_BY_ZONE.grasslands.contactDamage).toBe(1);
  });

  it('HP multiplier is non-decreasing along the game path', () => {
    for (let i = 1; i < ZONE_ORDER.length; i++) {
      expect(ENEMY_SCALE_BY_ZONE[ZONE_ORDER[i]].hpMult)
        .toBeGreaterThanOrEqual(ENEMY_SCALE_BY_ZONE[ZONE_ORDER[i - 1]].hpMult);
    }
  });

  it('contact damage is non-decreasing along the game path', () => {
    for (let i = 1; i < ZONE_ORDER.length; i++) {
      expect(ENEMY_SCALE_BY_ZONE[ZONE_ORDER[i]].contactDamage)
        .toBeGreaterThanOrEqual(ENEMY_SCALE_BY_ZONE[ZONE_ORDER[i - 1]].contactDamage);
    }
  });

  it('all values are positive', () => {
    for (const scale of Object.values(ENEMY_SCALE_BY_ZONE)) {
      expect(scale.hpMult).toBeGreaterThan(0);
      expect(scale.contactDamage).toBeGreaterThan(0);
    }
  });

  it('a grasslands enemy dies in a few base sword hits', () => {
    const hp = Math.round(ENEMY_MAX_HP * ENEMY_SCALE_BY_ZONE.grasslands.hpMult);
    expect(Math.ceil(hp / ATTACK_DAMAGE)).toBeLessThanOrEqual(3);
  });

  it('boss room enemies are at most 2x grasslands HP', () => {
    expect(ENEMY_SCALE_BY_ZONE.boss_room.hpMult).toBeLessThanOrEqual(2);
  });
});
