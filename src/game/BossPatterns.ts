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
export const BOSS_PATTERN_GAP_MS: Readonly<Record<BossPhase, number>> = { 1: 2200, 2: 1700, 3: 1200 };

/**
 * Damage is in half hearts before difficulty. It has to bite through a
 * geared Kael (12–20 health, up to 50 % armor): a breath is about three
 * hearts unarmored — two or three mistakes and the fight is over.
 */
export const BOSS_TUNING = {
  breath:  { windupMs: 850, activeMs: 700, reach: 215, spread: 58, dmg: 6,
             /** from phase 2 the flame follows Kael while it burns (deg/s) */
             sweepDegPerS: 55 },
  stomp:   { windupMs: 760, radius: 100, dmg: 6, waveTo: 300, waveMs: 700, waveBand: 15, waveDmg: 4 },
  meteors: { castMs: 500, count: { 1: 0, 2: 6, 3: 9 } as Record<BossPhase, number>, radius: 36,
             fallMs: 1100, staggerMs: 140, spread: 150, dmg: 5 },
  summon:  { castMs: 750, count: { 1: 0, 2: 2, 3: 3 } as Record<BossPhase, number>, maxAlive: 4, cooldownMs: 13000 },
  voidRing: { from: 340, to: 205, shrinkMs: 30000, tickMs: 900, dmg: 2 },
  /** phase 3: a few meteors keep falling on Kael between the patterns */
  drizzle: { everyMs: 4200, count: 3 },
  /** his bolts (MainScene sets Projectile.hurt) */
  boltDmg: 2,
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
