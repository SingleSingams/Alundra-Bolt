import { describe, it, expect } from 'vitest';
import {
  BOSS_PATTERN_POOL, BOSS_PATTERN_GAP_MS, BOSS_TUNING, pickPattern, meteorSpots, voidRingRadius, inWaveBand,
  type BossPhase,
} from '../BossPatterns';
import { DIFFICULTIES } from '../Difficulty';
import { DODGE_DURATION } from '../constants';

const seq = (...v: number[]) => { let i = 0; return () => v[i++ % v.length]; };

describe('Void Tyrant patterns', () => {
  it('phase 1 opens with breath and stomp; meteors and wolves come later', () => {
    expect([...BOSS_PATTERN_POOL[1]].sort()).toEqual(['breath', 'stomp']);
    for (const p of [2, 3] as BossPhase[]) {
      expect(BOSS_PATTERN_POOL[p]).toContain('meteors');
      expect(BOSS_PATTERN_POOL[p]).toContain('summon');
    }
    expect(BOSS_PATTERN_GAP_MS[3]).toBeLessThan(BOSS_PATTERN_GAP_MS[1]);
  });

  it('never repeats a pattern back to back, and waits for the summon cooldown', () => {
    for (const r of [0, 0.3, 0.6, 0.99]) {
      expect(pickPattern(1, 'breath', true, () => r)).toBe('stomp');
      expect(pickPattern(2, 'meteors', false, () => r)).not.toMatch(/meteors|summon/);
    }
    expect(pickPattern(3, 'breath', true, seq(0.99))).toBe('summon');
  });

  it('every blow is announced long enough to react, even on Schwer', () => {
    const shortest = Math.min(BOSS_TUNING.breath.windupMs, BOSS_TUNING.stomp.windupMs,
      BOSS_TUNING.meteors.castMs + BOSS_TUNING.meteors.fallMs) * DIFFICULTIES.hard.windup;
    expect(shortest).toBeGreaterThanOrEqual(600);
  });

  it('the shockwave is thinner than a roll covers — rolling through it works', () => {
    const { waveBand, waveTo, radius, waveMs } = BOSS_TUNING.stomp;
    const waveSpeed = (waveTo - radius) / waveMs; // px per ms
    // the band passes Kael's spot in less time than the roll's i-frames last
    expect((2 * waveBand) / waveSpeed).toBeLessThan(DODGE_DURATION);
    expect(inWaveBand(150, 150 + waveBand)).toBe(true);
    expect(inWaveBand(150, 150 + waveBand + 1)).toBe(false);
  });

  it('meteors start on Kael, never overlap, and leave gaps', () => {
    const r = BOSS_TUNING.meteors.radius;
    for (const count of [BOSS_TUNING.meteors.count[2], BOSS_TUNING.meteors.count[3]]) {
      let x = 0.137;
      const spots = meteorSpots(count, 500, 400, () => (x = (x * 9301 + 0.49297) % 1));
      expect(spots[0]).toEqual({ x: 500, y: 400 });
      expect(spots.length).toBe(count);
      for (let i = 0; i < spots.length; i++)
        for (let j = i + 1; j < spots.length; j++)
          expect(Math.hypot(spots[i].x - spots[j].x, spots[i].y - spots[j].y)).toBeGreaterThanOrEqual(r * 1.6);
    }
  });

  it('the void fire closes in steadily and stops at a fightable size', () => {
    const { from, to, shrinkMs } = BOSS_TUNING.voidRing;
    expect(voidRingRadius(0)).toBe(from);
    expect(voidRingRadius(shrinkMs / 2)).toBeLessThan(from);
    expect(voidRingRadius(shrinkMs)).toBe(to);
    expect(voidRingRadius(shrinkMs * 5)).toBe(to);
    // room for the boss's keep-distance plus a stomp wave
    expect(to).toBeGreaterThan(BOSS_TUNING.stomp.radius * 2);
  });

  it('his blows bite through a geared Kael (Normal)', () => {
    // ~16 health and 40 % armor: a breath or a slam still takes more than a heart
    for (const dmg of [BOSS_TUNING.breath.dmg, BOSS_TUNING.stomp.dmg, BOSS_TUNING.meteors.dmg]) {
      expect(Math.floor(dmg * 0.6)).toBeGreaterThanOrEqual(3);
    }
    expect(BOSS_TUNING.boltDmg).toBeGreaterThanOrEqual(2);
    expect(BOSS_TUNING.summon.count[3]).toBeGreaterThan(BOSS_TUNING.summon.count[2]);
  });
});
