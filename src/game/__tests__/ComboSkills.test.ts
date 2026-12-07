import { describe, it, expect } from 'vitest';
import {
  COMBO_STEPS, COMBO_WINDOW_MS, ENEMY_HIT_INVULN_MS, COMBAT_SKILLS, FURY_MAX, FURY_PER_HIT,
  FURY_PER_FINISHER, CRIT_CHANCE_BASE, CRIT_MULT, LIFE_ORB_CHANCE, LIFE_ORB_HEAL, ATTACK_DURATION,
} from '../constants';

describe('3-hit combo', () => {
  it('two quick slashes, then a heavier, slower finisher', () => {
    expect(COMBO_STEPS).toHaveLength(3);
    const [a, b, fin] = COMBO_STEPS;
    expect(a.cooldown).toBeLessThan(300);
    expect(b.cooldown).toBeLessThan(300);
    expect(fin.dmg).toBeGreaterThan(a.dmg);
    expect(fin.knock).toBeGreaterThan(a.knock);
    expect(fin.cooldown).toBeGreaterThan(a.cooldown);
  });

  it('quick slashes barely push, so the next one still reaches the enemy', () => {
    expect(COMBO_STEPS[0].knock).toBeLessThan(0.5);
    expect(COMBO_STEPS[1].knock).toBeLessThan(0.5);
  });

  it('a swing never lands inside the previous hit\'s invulnerability', () => {
    for (const s of COMBO_STEPS) expect(s.cooldown).toBeGreaterThan(ENEMY_HIT_INVULN_MS);
  });

  it('each swing is active for part of its cooldown and not longer than the painted strike', () => {
    for (const s of COMBO_STEPS) {
      expect(s.duration).toBeLessThan(s.cooldown);
      expect(s.duration).toBeLessThanOrEqual(ATTACK_DURATION + 20);
    }
    expect(COMBO_WINDOW_MS).toBeGreaterThan(300);
  });
});

describe('fury & skills', () => {
  it('three skills on 1/2/3, each affordable from a few hits', () => {
    expect(COMBAT_SKILLS.map(s => s.key)).toEqual(['1', '2', '3']);
    for (const s of COMBAT_SKILLS) {
      expect(s.cost).toBeLessThan(FURY_MAX);
      expect(Math.ceil(s.cost / FURY_PER_HIT)).toBeLessThanOrEqual(6);
      expect(s.cooldownMs).toBeGreaterThan(1000);
      expect(s.desc.length).toBeGreaterThan(10);
    }
    expect(FURY_PER_FINISHER).toBeGreaterThan(FURY_PER_HIT);
  });

  it('crits and life orbs stay in a sane range', () => {
    expect(CRIT_CHANCE_BASE).toBeGreaterThan(0);
    expect(CRIT_CHANCE_BASE).toBeLessThan(0.25);
    expect(CRIT_MULT).toBeGreaterThan(1.2);
    expect(LIFE_ORB_CHANCE).toBeGreaterThan(0);
    expect(LIFE_ORB_CHANCE).toBeLessThan(0.5);
    expect(LIFE_ORB_HEAL).toBeGreaterThanOrEqual(1);
  });
});

describe('packs & elites', async () => {
  const { PACK_BY_ZONE, PACK_TYPES, ELITE_AFFIXES, eliteName, RANK_REWARD } = await import('../constants');
  const { ZONE_CONFIGS } = await import('../ZoneConfigs');

  it('the village and the boss room stay without packs', () => {
    expect(PACK_BY_ZONE.grasslands.minions).toEqual([0, 0]);
    expect(PACK_BY_ZONE.boss_room.minions).toEqual([0, 0]);
    expect(PACK_BY_ZONE.grasslands.eliteChance).toBe(0);
  });

  it('no zone gets crowded beyond ~50 enemies on average (phones)', () => {
    for (const [zone, cfg] of Object.entries(ZONE_CONFIGS)) {
      const pack = PACK_BY_ZONE[zone as keyof typeof PACK_BY_ZONE];
      const leaders = cfg.enemySpawns.filter(s => (PACK_TYPES as readonly string[]).includes(s.type ?? 'basic')).length;
      const avg = cfg.enemySpawns.length + leaders * ((pack.minions[0] + pack.minions[1]) / 2 + pack.eliteChance);
      expect(avg, zone).toBeLessThan(50);
    }
  });

  it('elite names are proper German and rewards scale by rank', () => {
    expect(eliteName('basic', 'swift')).toBe('Flinker Goblin');
    expect(eliteName('speedrunner', 'burning')).toBe('Brennende Ratte');
    expect(Object.keys(ELITE_AFFIXES)).toHaveLength(3);
    expect(RANK_REWARD.elite).toBeGreaterThan(RANK_REWARD.normal);
    expect(RANK_REWARD.minion).toBeLessThan(RANK_REWARD.normal);
  });
});
