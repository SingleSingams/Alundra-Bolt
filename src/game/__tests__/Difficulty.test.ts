import { describe, it, expect, beforeEach } from 'vitest';
import { DIFFICULTIES, DIFFICULTY_IDS, Difficulty, scaleDamage, isDifficulty } from '../Difficulty';
import { SaveSystem } from '../SaveSystem';

describe('difficulty', () => {
  beforeEach(() => { localStorage.clear(); Difficulty.set('normal'); });

  it('normal is the neutral baseline', () => {
    const n = DIFFICULTIES.normal;
    expect([n.enemyDmg, n.enemyHp, n.bossHp, n.windup, n.orbs]).toEqual([1, 1, 1, 1, 1]);
  });

  it('each step is harder in every respect', () => {
    const [e, n, h] = DIFFICULTY_IDS.map(id => DIFFICULTIES[id]);
    for (const [a, b] of [[e, n], [n, h]]) {
      expect(a.enemyDmg).toBeLessThan(b.enemyDmg);
      expect(a.enemyHp).toBeLessThan(b.enemyHp);
      expect(a.bossHp).toBeLessThan(b.bossHp);
      expect(a.windup).toBeGreaterThan(b.windup); // less time to react
      expect(a.orbs).toBeGreaterThan(b.orbs);
      expect(a.maxAttackers).toBeLessThan(b.maxAttackers);
    }
  });

  it('a hit never drops below half a heart, and hard hurts more', () => {
    expect(scaleDamage(1, 'easy')).toBe(1);
    expect(scaleDamage(4, 'easy')).toBe(2);
    expect(scaleDamage(2, 'hard')).toBe(3);
    expect(scaleDamage(1, 'hard')).toBeGreaterThan(scaleDamage(1, 'normal'));
  });

  it('wind-ups on hard still leave time to react', () => {
    // the shortest wind-up (rat, 400 ms) stays above ~300 ms
    expect(400 * DIFFICULTIES.hard.windup).toBeGreaterThanOrEqual(300);
  });

  it('unknown values fall back to normal', () => {
    Difficulty.set('nightmare' as never);
    expect(Difficulty.id).toBe('normal');
    expect(isDifficulty('hard')).toBe(true);
    expect(isDifficulty(undefined)).toBe(false);
  });

  it('is stored per save; old saves load as normal', () => {
    localStorage.setItem('verdant-chronicles-save-0', JSON.stringify({ hp: 3 }));
    SaveSystem.setSlot(0);
    expect(SaveSystem.load()?.difficulty).toBe('normal');
    localStorage.setItem('verdant-chronicles-save-0', JSON.stringify({ hp: 3, difficulty: 'hard' }));
    expect(SaveSystem.load()?.difficulty).toBe('hard');
    expect(SaveSystem.listSlots()[0]?.difficulty).toBe('hard');
  });

  it('a new game remembers the picked difficulty until its first save', () => {
    SaveSystem.setPendingDifficulty('easy');
    expect(SaveSystem.getPendingDifficulty()).toBe('easy');
    SaveSystem.setPendingDifficulty('bogus' as never);
    expect(SaveSystem.getPendingDifficulty()).toBe('normal');
  });
});
