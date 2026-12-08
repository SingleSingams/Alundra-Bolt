/**
 * Difficulty (per save slot): scales what enemies and the boss deal and
 * take, how long wind-ups give you, and how often life orbs drop. Pure
 * module (no Phaser) — MainScene sets the current level from the save,
 * Enemy/Boss/CombatSystem read it.
 */
import { MAX_ATTACKERS } from './EnemyAttacks';

export type DifficultyId = 'easy' | 'normal' | 'hard';

export interface DifficultyTuning {
  label: string;
  /** short line for the menus */
  hint: string;
  /** damage enemies (and the boss) deal */
  enemyDmg: number;
  /** enemy health */
  enemyHp: number;
  /** boss health (on top of bossMaxHp) */
  bossHp: number;
  /** wind-up length (longer = more time to react) */
  windup: number;
  /** life orb drop chance multiplier */
  orbs: number;
  /** how many enemies may wind up at the same time */
  maxAttackers: number;
}

export const DIFFICULTIES: Readonly<Record<DifficultyId, DifficultyTuning>> = {
  easy:   { label: 'Leicht', hint: 'Für die Geschichte: Gegner treffen schwächer und holen länger aus.',
            enemyDmg: 0.5, enemyHp: 0.8, bossHp: 0.75, windup: 1.3, orbs: 1.5, maxAttackers: 1 },
  normal: { label: 'Normal', hint: 'Ausgewogen: Ausweichen lohnt sich.',
            enemyDmg: 1, enemyHp: 1, bossHp: 1, windup: 1, orbs: 1, maxAttackers: MAX_ATTACKERS },
  hard:   { label: 'Schwer', hint: 'Für Könner: harte Treffer, kurze Ansagen, wenig Heilung.',
            enemyDmg: 1.5, enemyHp: 1.3, bossHp: 1.3, windup: 0.85, orbs: 0.6, maxAttackers: 4 },
};

export const DIFFICULTY_IDS: readonly DifficultyId[] = ['easy', 'normal', 'hard'];

export function isDifficulty(v: unknown): v is DifficultyId {
  return v === 'easy' || v === 'normal' || v === 'hard';
}

/** Scale a hit (half hearts) by the difficulty — never below one. */
export function scaleDamage(amount: number, id: DifficultyId): number {
  return Math.max(1, Math.round(amount * DIFFICULTIES[id].enemyDmg));
}

let current: DifficultyId = 'normal';

export const Difficulty = {
  get id(): DifficultyId { return current; },
  get t(): DifficultyTuning { return DIFFICULTIES[current]; },
  set(id: DifficultyId): void { current = isDifficulty(id) ? id : 'normal'; },
  damage(amount: number): number { return scaleDamage(amount, current); },
};
