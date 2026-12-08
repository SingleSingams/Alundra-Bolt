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

  // what a typical Kael swings per zone (base 2 + gear tier + a few
  // attack_up/sword upgrades) — a normal enemy should take a real combo,
  // not one blow, and never become a sponge
  const EXPECTED_SWORD: Record<ZoneId, number> = {
    grasslands: 2, lakeside: 2, forest: 4, dungeon: 6, dungeon_interior: 8, boss_room: 10,
  };
  it('a normal enemy takes 2–5 hits from the sword expected in its zone', () => {
    for (const zone of Object.keys(EXPECTED_SWORD) as ZoneId[]) {
      const hp = Math.round(ENEMY_MAX_HP * ENEMY_SCALE_BY_ZONE[zone].hpMult);
      const hits = Math.ceil(hp / EXPECTED_SWORD[zone]);
      expect(hits, zone).toBeGreaterThanOrEqual(2);
      expect(hits, zone).toBeLessThanOrEqual(5);
    }
  });

  it('the deep zones hit hard enough to matter', () => {
    expect(ENEMY_SCALE_BY_ZONE.dungeon_interior.contactDamage).toBeGreaterThanOrEqual(4);
    expect(ENEMY_SCALE_BY_ZONE.boss_room.contactDamage).toBeGreaterThanOrEqual(5);
  });
});
