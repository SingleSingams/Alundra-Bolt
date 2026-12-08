/**
 * Telegraphed enemy attacks ("Kampf mit Ansage"). Pure data + geometry so the
 * hit shapes are unit-tested; Enemy.ts runs the state machine
 * (CHASE → WINDUP → STRIKE → RECOVER) and draws the ground markers.
 *
 * Coordinates are FEET space: the enemy's feet (container y + 12) against
 * Kael's feet (container y + 20) — the markers lie on the ground.
 */

export type AttackShape =
  /** a slice in front (sword slash, pincer, fire breath) */
  | 'arc'
  /** a disc some way ahead (overhead smash) */
  | 'circle'
  /** a disc around the attacker itself (ground slam) */
  | 'ring'
  /** a lane the attacker dashes along (lunge, pounce) */
  | 'line';

export interface EnemyAttackDef {
  shape: AttackShape;
  /** distance to Kael (feet) that starts the wind-up */
  trigger: number;
  windupMs: number;
  /** arc radius, circle/ring radius, line length */
  reach: number;
  /** arc: opening angle (deg); line: lane width (px) */
  spread: number;
  /** circle: how far ahead of the attacker its centre lies */
  offset?: number;
  /** line: dash speed of the attacker along the lane (px/s) */
  dashSpeed?: number;
  /** strike damage = the zone's base damage × this (half hearts, ≥ 1) */
  dmgMult: number;
  /** stands winded after the strike — the moment to punish */
  recoverMs: number;
  /** pause before the next wind-up (random in this range) */
  cooldownMs: readonly [number, number];
  /** the aim follows Kael for this share of the wind-up, then locks */
  trackFor: number;
}

/** Per enemy type. Rangers have no melee strike — they aim (RANGER_AIM_MS). */
export const ENEMY_ATTACKS: Readonly<Record<string, EnemyAttackDef>> = {
  // goblin: quick slash in front
  basic:       { shape: 'arc',    trigger: 50,  windupMs: 480, reach: 50,  spread: 120, dmgMult: 1.5, recoverMs: 420, cooldownMs: [1100, 1700], trackFor: 0.5 },
  // orc: slow overhead smash ahead — big hit, long recovery
  shielder:    { shape: 'circle', trigger: 60,  windupMs: 720, reach: 34,  spread: 0, offset: 30, dmgMult: 2, recoverMs: 700, cooldownMs: [1450, 2100], trackFor: 0.55 },
  // rat: short, fast lunge
  speedrunner: { shape: 'line',   trigger: 110, windupMs: 400, reach: 110, spread: 22, dashSpeed: 520, dmgMult: 1, recoverMs: 380, cooldownMs: [1100, 1600], trackFor: 0.45 },
  // shadow wolf: long pounce
  wolf:        { shape: 'line',   trigger: 145, windupMs: 470, reach: 150, spread: 26, dashSpeed: 600, dmgMult: 1.5, recoverMs: 520, cooldownMs: [1350, 1900], trackFor: 0.45 },
  // mud crab: pincer snap
  crab:        { shape: 'arc',    trigger: 46,  windupMs: 600, reach: 48,  spread: 100, dmgMult: 1.5, recoverMs: 620, cooldownMs: [1300, 1850], trackFor: 0.5 },
  // forest guardian: slam around itself
  guardian:    { shape: 'ring',   trigger: 92,  windupMs: 950, reach: 86,  spread: 0, dmgMult: 1.5, recoverMs: 900, cooldownMs: [1750, 2400], trackFor: 0 },
  // dragons: fire breath cone
  dragon:      { shape: 'arc',    trigger: 112, windupMs: 680, reach: 118, spread: 55, dmgMult: 1, recoverMs: 700, cooldownMs: [1600, 2250], trackFor: 0.6 },
  'dragon-red':{ shape: 'arc',    trigger: 112, windupMs: 620, reach: 124, spread: 60, dmgMult: 1, recoverMs: 650, cooldownMs: [1500, 2100], trackFor: 0.6 },
};

/** Archers show their aim line this long before the arrow flies. */
export const RANGER_AIM_MS = 520;
/** At most this many enemies wind up at once on Normal — packs stay readable
 *  (Difficulty.maxAttackers: 1 on Leicht, 4 on Schwer). */
export const MAX_ATTACKERS = 3;
/** Kael's feet circle: a strike that grazes it still counts. */
export const HIT_TOLERANCE = 9;
/** Skill hits with at least this stun break a wind-up (light slashes don't). */
export const INTERRUPT_STUN_MS = 300;
/** Scene event Enemy emits when Kael rolls through a strike that would have hit. */
export const PERFECT_DODGE_EVENT = 'perfect-dodge';
/** Scene event: the first wind-up of the session (MainScene shows a one-time tip). */
export const FIRST_WINDUP_EVENT = 'first-windup';

/** Half hearts a strike takes, from the zone's base damage. */
export function strikeDamage(def: EnemyAttackDef, zoneDamage: number): number {
  return Math.max(1, Math.round(zoneDamage * def.dmgMult));
}

/** Centre of a circle attack (ahead of the attacker along `angle`, radians). */
export function circleCentre(def: EnemyAttackDef, ox: number, oy: number, angle: number): { x: number; y: number } {
  const off = def.shape === 'circle' ? def.offset ?? 0 : 0;
  return { x: ox + Math.cos(angle) * off, y: oy + Math.sin(angle) * off };
}

/** A slice of `reach` px and `spreadDeg` opening towards `angle` (radians). */
export function inArc(ox: number, oy: number, angle: number, reach: number, spreadDeg: number, px: number, py: number): boolean {
  const dx = px - ox;
  const dy = py - oy;
  const dist = Math.hypot(dx, dy);
  if (dist > reach + HIT_TOLERANCE) return false;
  if (dist <= 16) return true; // right on top of the attacker
  let diff = Math.atan2(dy, dx) - angle;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  // the tolerance widens the slice by Kael's own width at that distance
  const half = (spreadDeg / 2) * (Math.PI / 180) + Math.atan2(HIT_TOLERANCE, dist);
  return Math.abs(diff) <= half;
}

/**
 * Does the strike of `def`, launched from (ox, oy) towards `angle` (radians),
 * reach a target standing at (px, py)? Lines are checked along their whole
 * lane (the dash itself hits on contact; this is used for the perfect dodge).
 */
export function inAttackArea(def: EnemyAttackDef, ox: number, oy: number, angle: number, px: number, py: number): boolean {
  const dx = px - ox;
  const dy = py - oy;
  const dist = Math.hypot(dx, dy);
  switch (def.shape) {
    case 'ring':
      return dist <= def.reach + HIT_TOLERANCE;
    case 'circle': {
      const c = circleCentre(def, ox, oy, angle);
      return Math.hypot(px - c.x, py - c.y) <= def.reach + HIT_TOLERANCE;
    }
    case 'arc':
      return inArc(ox, oy, angle, def.reach, def.spread, px, py);
    case 'line': {
      const ux = Math.cos(angle);
      const uy = Math.sin(angle);
      const along = dx * ux + dy * uy;
      const side = Math.abs(-dx * uy + dy * ux);
      return along >= -HIT_TOLERANCE && along <= def.reach + HIT_TOLERANCE
        && side <= def.spread / 2 + HIT_TOLERANCE;
    }
  }
}
