import { describe, it, expect, beforeEach } from 'vitest';
import {
  ACHIEVEMENTS, BESTIARY, emptyStats, parseStats, newlyUnlocked, formatPlayTime, type AchievementContext,
} from '../Achievements';
import { ENEMY_ATTACKS } from '../EnemyAttacks';
import { SaveSystem } from '../SaveSystem';

const ctx: AchievementContext = { shards: 0, totalShards: 6, totalQuests: 23, totalWaystones: 5 };

describe('achievements', () => {
  beforeEach(() => localStorage.clear());

  it('have unique ids, a reward and a reachable goal', () => {
    const ids = new Set(ACHIEVEMENTS.map(a => a.id));
    expect(ids.size).toBe(ACHIEVEMENTS.length);
    for (const a of ACHIEVEMENTS) {
      expect(a.reward, a.id).toBeGreaterThan(0);
      expect(a.title.length).toBeGreaterThan(2);
      expect(a.progress(emptyStats(), ctx)[1], a.id).toBeGreaterThan(0);
    }
  });

  it('a fresh run has none; the first kill unlocks the first one', () => {
    expect(newlyUnlocked(emptyStats(), ctx, new Set())).toEqual([]);
    const s = emptyStats();
    s.kills = 1;
    expect(newlyUnlocked(s, ctx, new Set()).map(a => a.id)).toEqual(['first_blood']);
    expect(newlyUnlocked(s, ctx, new Set(['first_blood']))).toEqual([]);
  });

  it('the story ones follow the world: shards, quests, waystones, the boss', () => {
    const s = emptyStats();
    s.questsDone = 23; s.waystones = 5; s.bossKills = 1; s.bossKillsHard = 1;
    const ids = newlyUnlocked(s, { ...ctx, shards: 6 }, new Set()).map(a => a.id);
    for (const id of ['all_quests', 'helper', 'song', 'traveller', 'redeemer', 'unbowed']) expect(ids).toContain(id);
  });

  it('the bestiary knows every enemy that can strike or shoot', () => {
    const known = new Set(BESTIARY.map(b => b.type));
    for (const t of [...Object.keys(ENEMY_ATTACKS), 'ranger']) expect(known.has(t), t).toBe(true);
    const s = emptyStats();
    for (const b of BESTIARY) s.byType[b.type] = 1;
    expect(newlyUnlocked(s, ctx, new Set()).map(a => a.id)).toContain('bestiary');
  });

  it('stats from a save are sanitised', () => {
    const s = parseStats({ kills: 12, elites: -3, playMs: 'x', byType: { wolf: 4, bad: -1 }, bogus: 7 });
    expect(s.kills).toBe(12);
    expect(s.elites).toBe(0);
    expect(s.playMs).toBe(0);
    expect(s.byType).toEqual({ wolf: 4 });
    expect((s as unknown as Record<string, unknown>).bogus).toBeUndefined();
    expect(parseStats(null)).toEqual(emptyStats());
  });

  it('old saves load with empty stats; stats survive a save round trip', () => {
    localStorage.setItem('verdant-chronicles-save-0', JSON.stringify({ hp: 4 }));
    SaveSystem.setSlot(0);
    const old = SaveSystem.load()!;
    expect(old.stats).toEqual(emptyStats());
    expect(old.achievements).toEqual([]);
    old.stats.kills = 42;
    old.stats.byType.wolf = 3;
    old.achievements = ['first_blood'];
    SaveSystem.save(old);
    const back = SaveSystem.load()!;
    expect(back.stats.kills).toBe(42);
    expect(back.stats.byType.wolf).toBe(3);
    expect(back.achievements).toEqual(['first_blood']);
  });

  it('play time reads naturally', () => {
    expect(formatPlayTime(0)).toBe('0 min');
    expect(formatPlayTime(12 * 60000)).toBe('12 min');
    expect(formatPlayTime(83 * 60000)).toBe('1 h 23 min');
  });
});
