import { describe, it, expect } from 'vitest';
import {
  COMBO_XP_MULT,
  XP_BY_ENEMY_TYPE,
  XP_PER_ENEMY,
  ZONE_LOOT_TABLE,
  rollLoot,
  SKILL_SYNERGIES,
  LevelUpSkill,
  DODGE_DURATION,
  DODGE_COOLDOWN,
  DODGE_COOLDOWN_SKILLED,
  DODGE_SPEED,
  DODGE_SPEED_SKILLED,
  ENEMY_KNOCKBACK_MS,
  ENEMY_STUN_MS,
  ENEMY_KNOCKBACK_SPEED,
  PLAYER_PUSHBACK_MS,
  PLAYER_PUSHBACK_SPEED,
  AIM_ASSIST_RANGE,
  AIM_ASSIST_CONE_DEG,
  ATTACK_BUFFER_MS,
  BOW_COOLDOWN,
  ATTACK_COOLDOWN,
} from '../constants';

// ─── Combo XP multiplier ─────────────────────────────────────────────────────

describe('COMBO_XP_MULT', () => {
  const getMultiplier = (combo: number): number => {
    const entry = COMBO_XP_MULT.find(e => combo >= e.min);
    return entry ? entry.mult : 1;
  };

  it('combo 0 → ×1.0', () => {
    expect(getMultiplier(0)).toBe(1);
  });

  it('combo 2 → ×1.0', () => {
    expect(getMultiplier(2)).toBe(1);
  });

  it('combo 14 → ×1.0 (a few hits are no streak)', () => {
    expect(getMultiplier(14)).toBe(1);
  });

  it('combo 15 → ×1.1', () => {
    expect(getMultiplier(15)).toBe(1.1);
  });

  it('combo 30+ → ×1.25 (the bonus stays small: skills tick many hits)', () => {
    expect(getMultiplier(30)).toBe(1.25);
    expect(getMultiplier(200)).toBe(1.25);
  });

  it('tiers are sorted highest-first so find() returns highest match', () => {
    for (let i = 1; i < COMBO_XP_MULT.length; i++) {
      expect(COMBO_XP_MULT[i - 1].min).toBeGreaterThan(COMBO_XP_MULT[i].min);
    }
  });
});

// ─── XP by enemy type ────────────────────────────────────────────────────────

describe('XP_BY_ENEMY_TYPE', () => {
  it('dragon-red gives more XP than dragon', () => {
    expect(XP_BY_ENEMY_TYPE['dragon-red']).toBeGreaterThan(XP_BY_ENEMY_TYPE['dragon']);
  });

  it('all enemy types give at least XP_PER_ENEMY', () => {
    for (const xp of Object.values(XP_BY_ENEMY_TYPE)) {
      expect(xp).toBeGreaterThanOrEqual(XP_PER_ENEMY);
    }
  });

  it('dragon gives more than basic enemy', () => {
    expect(XP_BY_ENEMY_TYPE['dragon']).toBeGreaterThan(XP_BY_ENEMY_TYPE['basic']);
  });
});

// ─── Zone loot tables ────────────────────────────────────────────────────────

describe('ZONE_LOOT_TABLE + rollLoot', () => {
  it('all zones have non-empty loot tables', () => {
    for (const [, table] of Object.entries(ZONE_LOOT_TABLE)) {
      expect(table.length).toBeGreaterThan(0);
    }
  });

  it('boss_room table contains no hearts', () => {
    const bossItems = ZONE_LOOT_TABLE['boss_room'].map(e => e.item);
    expect(bossItems).not.toContain('heart');
  });

  it('boss_room weights sum to 100', () => {
    const total = ZONE_LOOT_TABLE['boss_room'].reduce((s, e) => s + e.weight, 0);
    expect(total).toBe(100);
  });

  it('rollLoot always returns an item from the table', () => {
    const table = ZONE_LOOT_TABLE['dungeon_interior'];
    const validItems = new Set(table.map(e => e.item));
    for (let i = 0; i < 50; i++) {
      expect(validItems.has(rollLoot(table))).toBe(true);
    }
  });

  it('rollLoot returns last item when rng forces it', () => {
    const table = [{ item: 'heart' as const, weight: 100 }];
    expect(rollLoot(table)).toBe('heart');
  });

  it('grasslands table contains heart pickups', () => {
    const grassItems = ZONE_LOOT_TABLE['grasslands'].map(e => e.item);
    expect(grassItems).toContain('heart');
  });
});

// ─── Skill synergies ─────────────────────────────────────────────────────────

describe('SKILL_SYNERGIES', () => {
  const hasSynergy = (skills: LevelUpSkill[]): boolean => {
    for (const syn of SKILL_SYNERGIES) {
      const needed = [...syn.requires];
      const available = [...skills];
      let matched = true;
      for (const req of needed) {
        const idx = available.indexOf(req);
        if (idx === -1) { matched = false; break; }
        available.splice(idx, 1);
      }
      if (matched) return true;
    }
    return false;
  };

  it('attack_up + attack_up triggers Durchdringende Schüsse', () => {
    expect(hasSynergy(['attack_up', 'attack_up'])).toBe(true);
  });

  it('attack_up + shield triggers Parrier-Meister', () => {
    expect(hasSynergy(['attack_up', 'shield'])).toBe(true);
  });

  it('xp_boost + hp_up triggers Heilsame Tränke', () => {
    expect(hasSynergy(['xp_boost', 'hp_up'])).toBe(true);
  });

  it('double_shot + attack_up triggers Sturmschütze', () => {
    expect(hasSynergy(['double_shot', 'attack_up'])).toBe(true);
  });

  it('vampire + hp_up triggers Lebenshunger', () => {
    expect(hasSynergy(['vampire', 'hp_up'])).toBe(true);
  });

  it('single skill alone does not trigger any synergy', () => {
    expect(hasSynergy(['attack_up'])).toBe(false);
  });
});

// ─── WP6 combat-feel invariants ──────────────────────────────────────────────

describe('dodge roll constants', () => {
  it('the roll ends before its cooldown does (no permanent rolling)', () => {
    expect(DODGE_DURATION).toBeLessThan(DODGE_COOLDOWN);
    expect(DODGE_DURATION).toBeLessThan(DODGE_COOLDOWN_SKILLED);
  });

  it('the dash skill strictly improves the roll', () => {
    expect(DODGE_COOLDOWN_SKILLED).toBeLessThan(DODGE_COOLDOWN);
    expect(DODGE_SPEED_SKILLED).toBeGreaterThan(DODGE_SPEED);
  });
});

describe('knockback / stun constants', () => {
  it('enemy knockback and stun are short, positive interrupts', () => {
    expect(ENEMY_KNOCKBACK_MS).toBeGreaterThan(0);
    expect(ENEMY_KNOCKBACK_MS).toBeLessThanOrEqual(400);
    expect(ENEMY_STUN_MS).toBeGreaterThan(0);
    expect(ENEMY_STUN_MS).toBeLessThanOrEqual(600);
    expect(ENEMY_KNOCKBACK_SPEED).toBeGreaterThan(0);
  });

  it('player pushback is shorter than the i-frame window', () => {
    expect(PLAYER_PUSHBACK_MS).toBeGreaterThan(0);
    expect(PLAYER_PUSHBACK_MS).toBeLessThan(1500);
    expect(PLAYER_PUSHBACK_SPEED).toBeGreaterThan(0);
  });
});

describe('aim assist + input buffer constants', () => {
  it('the assist cone covers at most one 45° facing sector per side', () => {
    expect(AIM_ASSIST_CONE_DEG).toBeGreaterThan(0);
    expect(AIM_ASSIST_CONE_DEG).toBeLessThanOrEqual(45);
    expect(AIM_ASSIST_RANGE).toBeGreaterThan(0);
  });

  it('the attack buffer outlives the attack cooldown remainder', () => {
    expect(ATTACK_BUFFER_MS).toBeGreaterThan(0);
    expect(ATTACK_BUFFER_MS).toBeLessThan(ATTACK_COOLDOWN + 1000);
    expect(BOW_COOLDOWN).toBeGreaterThan(0);
  });
});

// ─── Boss durability ─────────────────────────────────────────────────────────

import { bossMaxHp, BOSS_PHASE2_AT, BOSS_PHASE3_AT, COMBO_STEPS, CRIT_CHANCE_BASE, CRIT_MULT } from '../constants';

describe('bossMaxHp', () => {
  // average sword hit over the 3-step combo incl. crits
  const comboAvg = COMBO_STEPS.reduce((a, s) => a + s.dmg, 0) / COMBO_STEPS.length;
  const perHit = (dmg: number) => dmg * comboAvg * (1 + CRIT_CHANCE_BASE * (CRIT_MULT - 1));
  const hitsToKill = (dmg: number) => bossMaxHp(dmg) / perHit(dmg);

  it('never falls to a handful of blows, however strong Kael is', () => {
    for (const dmg of [4, 8, 12, 16, 24, 40]) expect(hitsToKill(dmg)).toBeGreaterThanOrEqual(15);
  });

  it('stays a fight, not a grind, for a modest build', () => {
    expect(hitsToKill(4)).toBeLessThanOrEqual(40);
    expect(hitsToKill(8)).toBeLessThanOrEqual(30);
  });

  it('a stronger sword still wins faster', () => {
    expect(hitsToKill(16)).toBeLessThan(hitsToKill(8));
    expect(hitsToKill(8)).toBeLessThan(hitsToKill(4));
  });

  it('NG+ makes the boss tougher; phases come in order', () => {
    expect(bossMaxHp(10, 1)).toBeGreaterThan(bossMaxHp(10, 0));
    expect(BOSS_PHASE2_AT).toBeGreaterThan(BOSS_PHASE3_AT);
    expect(BOSS_PHASE3_AT).toBeGreaterThan(0);
  });
});
