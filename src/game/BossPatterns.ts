/**
 * The Void Tyrant's attack patterns — pure tuning + helpers (unit-tested);
 * Boss.ts runs and draws them. Every blow is announced on the ground first,
 * like the regular enemies' strikes (EnemyAttacks.ts).
 *
 *   Feueratem  — a fire cone aimed at Kael, then a short burst of flame
 *   Stampfer   — a slam around the Tyrant, then a shockwave rolling outwards
 *                (roll through it — or keep your distance)
 *   Meteore    — marked circles rain around Kael (phase 2+)
 *   Schatten   — he calls shadow wolves (phase 2+)
 *   Leerenfeuer — phase 3: void fire closes in from the arena's edge
 */

export type BossPattern = 'breath' | 'stomp' | 'meteors' | 'summon';
export type BossPhase = 1 | 2 | 3;

export const BOSS_PATTERN_POOL: Readonly<Record<BossPhase, readonly BossPattern[]>> = {
  1: ['breath', 'stomp'],
  2: ['breath', 'stomp', 'meteors', 'summon'],
  3: ['breath', 'stomp', 'meteors', 'summon'],
};

/** Pause between two patterns (bolts fly in between). */
export const BOSS_PATTERN_GAP_MS: Readonly<Record<BossPhase, number>> = { 1: 2900, 2: 2400, 3: 1800 };

export const BOSS_TUNING = {
  breath:  { windupMs: 850, activeMs: 650, reach: 215, spread: 58, dmg: 3 },
  stomp:   { windupMs: 780, radius: 100, dmg: 3, waveTo: 300, waveMs: 700, waveBand: 15, waveDmg: 2 },
  meteors: { castMs: 520, count: { 1: 0, 2: 5, 3: 8 } as Record<BossPhase, number>, radius: 36,
             fallMs: 1150, staggerMs: 150, spread: 150, dmg: 3 },
  summon:  { castMs: 750, count: 2, maxAlive: 3, cooldownMs: 15000 },
  voidRing: { from: 340, to: 205, shrinkMs: 32000, tickMs: 900, dmg: 1 },
} as const;

/** Scene event: the Tyrant calls shadow wolves at these spots. */
export const BOSS_SUMMON_EVENT = 'boss-summon';

/** Radius of the safe circle `elapsedMs` after the void fire rose. */
export function voidRingRadius(elapsedMs: number): number {
  const { from, to, shrinkMs } = BOSS_TUNING.voidRing;
  const t = Math.min(1, Math.max(0, elapsedMs / shrinkMs));
  return from + (to - from) * t;
}

/**
 * Next pattern: random from the phase's pool, never the same twice in a row,
 * summons only when the cooldown allows it. `rand` returns [0, 1).
 */
export function pickPattern(phase: BossPhase, last: BossPattern | null, summonReady: boolean, rand: () => number): BossPattern {
  const pool = BOSS_PATTERN_POOL[phase].filter(p => p !== last && (p !== 'summon' || summonReady));
  const list = pool.length ? pool : BOSS_PATTERN_POOL[phase].filter(p => p !== 'summon');
  return list[Math.min(list.length - 1, Math.floor(rand() * list.length))];
}

/**
 * Meteor impact spots: the first right where Kael stands (he has to move),
 * the rest scattered around him, none closer than a meteor's width to
 * another — there is always a gap to step into.
 */
export function meteorSpots(count: number, px: number, py: number, rand: () => number): Array<{ x: number; y: number }> {
  const { radius, spread } = BOSS_TUNING.meteors;
  const spots = [{ x: px, y: py }];
  let guard = 0;
  while (spots.length < count && guard++ < count * 30) {
    const a = rand() * Math.PI * 2;
    const r = radius * 1.2 + rand() * spread;
    const s = { x: px + Math.cos(a) * r, y: py + Math.sin(a) * r * 0.85 };
    if (spots.every(o => Math.hypot(o.x - s.x, o.y - s.y) >= radius * 1.6)) spots.push(s);
  }
  return spots;
}

/** Is a point inside the slam's ring band at radius `r`? */
export function inWaveBand(r: number, dist: number): boolean {
  return Math.abs(dist - r) <= BOSS_TUNING.stomp.waveBand;
}
