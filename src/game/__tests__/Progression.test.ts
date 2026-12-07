import { describe, it, expect } from 'vitest';
import {
  killXp, XP_THRESHOLDS, MAX_LEVEL, XP_PER_BOSS, COMBO_XP_MULT, PACK_BY_ZONE, PACK_TYPES,
  type ZoneId,
} from '../constants';
import { ZONE_CONFIGS } from '../ZoneConfigs';
import { SIDE_QUESTS } from '../StoryScript';

/**
 * The pace of a whole run, computed from the real data: every zone cleared
 * once (packs and elites at their expected rates), every side quest, the
 * boss. Guards against the "level 7 after two minutes" kind of imbalance.
 */
const levelFor = (xp: number): number => {
  let lvl = 1;
  for (const t of XP_THRESHOLDS) if (xp >= t) lvl++;
  return Math.min(lvl, MAX_LEVEL);
};

const ORDER: ZoneId[] = ['grasslands', 'lakeside', 'forest', 'dungeon', 'dungeon_interior', 'boss_room'];

/** Expected XP for killing everything in a zone once. */
function zoneKillXp(zone: ZoneId): number {
  const pack = PACK_BY_ZONE[zone];
  let xp = 0;
  for (const sp of ZONE_CONFIGS[zone].enemySpawns) {
    const type = sp.type ?? 'basic';
    const packs = (PACK_TYPES as readonly string[]).includes(type);
    const p = packs ? pack.eliteChance : 0;
    xp += (1 - p) * killXp(type, 'normal', zone) + p * killXp(type, 'elite', zone);
    if (packs) {
      const minions = (pack.minions[0] + pack.minions[1]) / 2;
      const minionType = type === 'ranger' || type === 'shielder' ? 'basic' : type;
      xp += minions * killXp(minionType, 'minion', zone);
    }
  }
  if (zone === 'forest') xp += killXp('guardian', 'normal', zone);
  if (zone === 'boss_room') xp += XP_PER_BOSS;
  return xp;
}

/** Side quest XP by the zone its giver lives in. */
function zoneQuestXp(zone: ZoneId): number {
  let xp = 0;
  for (const q of SIDE_QUESTS) {
    const home = ORDER.find(z => ZONE_CONFIGS[z].npcs.some(n => n.id === q.giver));
    if (home === zone) xp += q.rewardXp;
  }
  return xp;
}

describe('progression pace', () => {
  const rows = ORDER.map(z => ({ zone: z, kills: Math.round(zoneKillXp(z)), quests: zoneQuestXp(z) }));

  it('two minutes of fighting in the forest are worth at most one level', () => {
    // ~15 kills: 5 pack leaders, 9 companions, 1 elite — at the best combo bonus
    const best = COMBO_XP_MULT[0].mult;
    const xp = (5 * killXp('wolf', 'normal', 'forest') + 9 * killXp('wolf', 'minion', 'forest') + killXp('basic', 'elite', 'forest')) * best;
    expect(levelFor(xp)).toBeLessThanOrEqual(2);
  });

  it('the combo bonus stays a bonus (skills tick many hits per second)', () => {
    expect(Math.max(...COMBO_XP_MULT.map(c => c.mult))).toBeLessThanOrEqual(1.3);
  });

  it('village, lake and forest done completely: level 3–6', () => {
    const xp = rows.slice(0, 3).reduce((a, r) => a + r.kills + r.quests, 0);
    expect(levelFor(xp)).toBeGreaterThanOrEqual(3);
    expect(levelFor(xp)).toBeLessThanOrEqual(6);
  });

  it('the cap is reached only with (nearly) everything done, not before the boss room', () => {
    const beforeBoss = rows.slice(0, 5).reduce((a, r) => a + r.kills + r.quests, 0);
    const all = rows.reduce((a, r) => a + r.kills + r.quests, 0);
    expect(levelFor(beforeBoss)).toBeLessThan(MAX_LEVEL);
    expect(levelFor(all)).toBeGreaterThanOrEqual(MAX_LEVEL - 1);
  });

  it('a typical run (70 % of the enemies, half the side quests) meets the tyrant at level 6–9', () => {
    const xp = rows.slice(0, 5).reduce((a, r) => a + r.kills * 0.7 + r.quests * 0.5, 0);
    expect(levelFor(xp)).toBeGreaterThanOrEqual(6);
    expect(levelFor(xp)).toBeLessThanOrEqual(9);
  });

  it('every level-up step costs more than the one before', () => {
    for (let i = 1; i < XP_THRESHOLDS.length; i++) {
      const step = XP_THRESHOLDS[i] - XP_THRESHOLDS[i - 1];
      const prev = i === 1 ? XP_THRESHOLDS[0] : XP_THRESHOLDS[i - 1] - XP_THRESHOLDS[i - 2];
      expect(step).toBeGreaterThan(prev);
    }
  });

  it('prints the table', () => {
    let acc = 0;
    for (const r of rows) {
      acc += r.kills + r.quests;
      console.log(`${r.zone.padEnd(17)} kills ${String(r.kills).padStart(4)}  quests ${String(r.quests).padStart(4)}  total ${String(Math.round(acc)).padStart(5)} → Lv ${levelFor(acc)}`);
    }
    expect(acc).toBeGreaterThan(0);
  });
});
