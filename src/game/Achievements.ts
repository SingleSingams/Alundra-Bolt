/**
 * Run statistics, achievements (with small gold rewards) and the bestiary.
 * Pure module (no Phaser) — MainScene counts, checks and saves; the
 * Erfolge screen and the victory screen read it.
 */

export interface GameStats {
  kills: number;
  elites: number;
  perfectDodges: number;
  chests: number;
  /** side quests handed in */
  questsDone: number;
  /** items refined / re-rolled at Torvin's */
  forged: number;
  goldEarned: number;
  /** time spent in the world (not in menus) */
  playMs: number;
  deaths: number;
  bossKills: number;
  bossKillsHard: number;
  /** waystones awakened */
  waystones: number;
  /** kills per enemy type (bestiary) */
  byType: Record<string, number>;
}

export function emptyStats(): GameStats {
  return {
    kills: 0, elites: 0, perfectDodges: 0, chests: 0, questsDone: 0, forged: 0,
    goldEarned: 0, playMs: 0, deaths: 0, bossKills: 0, bossKillsHard: 0, waystones: 0, byType: {},
  };
}

/** Sanitise stats coming from a save (unknown fields dropped, bad numbers → 0). */
export function parseStats(raw: unknown): GameStats {
  const s = emptyStats();
  if (!raw || typeof raw !== 'object') return s;
  const r = raw as Record<string, unknown>;
  for (const k of Object.keys(s) as Array<keyof GameStats>) {
    if (k === 'byType') continue;
    const v = r[k];
    if (typeof v === 'number' && Number.isFinite(v) && v >= 0) (s[k] as number) = v;
  }
  if (r.byType && typeof r.byType === 'object') {
    for (const [t, v] of Object.entries(r.byType as Record<string, unknown>)) {
      if (typeof v === 'number' && Number.isFinite(v) && v >= 0) s.byType[t] = v;
    }
  }
  return s;
}

/** The bestiary: every kind of foe, in the order you meet them. */
export const BESTIARY: ReadonlyArray<{ type: string; name: string; desc: string }> = [
  { type: 'crab', name: 'Schlammkrabbe', desc: 'Harter Panzer, kneift mit der Schere. Langsam — geh hinter sie.' },
  { type: 'basic', name: 'Schattengoblin', desc: 'Holt mit der Klinge aus und schlägt nach vorn. Ein Schritt zur Seite genügt.' },
  { type: 'speedrunner', name: 'Gepanzerte Ratte', desc: 'Springt in gerader Linie. Wer quer ausweicht, lacht zuletzt.' },
  { type: 'wolf', name: 'Schattenwolf', desc: 'Jagt im Rudel und springt weit. Rolle durch seinen Sprung.' },
  { type: 'ranger', name: 'Flinker Schütze', desc: 'Zielt erst, dann schießt er. Sobald die Linie stillsteht: zur Seite!' },
  { type: 'shielder', name: 'Ork-Schildträger', desc: 'Sein Schild fängt den ersten Hieb. Sein Hammerschlag ist langsam, aber schwer.' },
  { type: 'dragon', name: 'Schattendrache', desc: 'Speit Feuer in einem Kegel. Bleib aus der Flamme oder komm ihm ganz nah.' },
  { type: 'dragon-red', name: 'Glutdrache', desc: 'Schneller und heißer als seine dunklen Brüder.' },
  { type: 'guardian', name: 'Verderbter Hüter', desc: 'Ein Baumgeist, den die Leere vergiftet hat. Sein Stampfen trifft rundum.' },
];

export interface AchievementContext {
  shards: number;
  totalShards: number;
  totalQuests: number;
  totalWaystones: number;
}

export interface AchievementDef {
  id: string;
  title: string;
  desc: string;
  /** gold paid when it unlocks */
  reward: number;
  /** current / goal (for the progress bar) */
  progress: (s: GameStats, c: AchievementContext) => [number, number];
}

const count = (get: (s: GameStats, c: AchievementContext) => number, goal: number | ((c: AchievementContext) => number)) =>
  (s: GameStats, c: AchievementContext): [number, number] => {
    const g = typeof goal === 'number' ? goal : goal(c);
    return [Math.min(get(s, c), g), g];
  };

export const ACHIEVEMENTS: readonly AchievementDef[] = [
  { id: 'first_blood', title: 'Erstes Blut', desc: 'Besiege deinen ersten Gegner.', reward: 5, progress: count(s => s.kills, 1) },
  { id: 'hunter', title: 'Schattenjäger', desc: 'Besiege 50 Gegner.', reward: 25, progress: count(s => s.kills, 50) },
  { id: 'scourge', title: 'Geißel der Leere', desc: 'Besiege 250 Gegner.', reward: 75, progress: count(s => s.kills, 250) },
  { id: 'elite', title: 'Elitejäger', desc: 'Besiege 5 Elite-Gegner.', reward: 30, progress: count(s => s.elites, 5) },
  { id: 'champion', title: 'Champion', desc: 'Besiege 25 Elite-Gegner.', reward: 80, progress: count(s => s.elites, 25) },
  { id: 'dancer', title: 'Tänzer', desc: 'Weiche 10 Angriffen perfekt aus.', reward: 30, progress: count(s => s.perfectDodges, 10) },
  { id: 'windspirit', title: 'Windgeist', desc: 'Weiche 50 Angriffen perfekt aus.', reward: 80, progress: count(s => s.perfectDodges, 50) },
  { id: 'treasure', title: 'Schatzsucher', desc: 'Öffne 10 Schatztruhen.', reward: 30, progress: count(s => s.chests, 10) },
  { id: 'helper', title: 'Helfer des Dorfes', desc: 'Gib 10 Aufträge ab.', reward: 40, progress: count(s => s.questsDone, 10) },
  { id: 'all_quests', title: 'Held von Aelindra', desc: 'Gib alle Aufträge ab.', reward: 100, progress: count(s => s.questsDone, c => c.totalQuests) },
  { id: 'song', title: 'Das ganze Lied', desc: 'Finde alle Liedfragmente.', reward: 60, progress: count((_s, c) => c.shards, c => c.totalShards) },
  { id: 'smith', title: 'Meisterschmied', desc: 'Lass Torvin 5-mal schmieden.', reward: 40, progress: count(s => s.forged, 5) },
  { id: 'traveller', title: 'Weitgereist', desc: 'Erwecke alle Wegkristalle.', reward: 30, progress: count(s => s.waystones, c => c.totalWaystones) },
  { id: 'guardian', title: 'Hüter-Bezwinger', desc: 'Besiege den Verderbten Hüter.', reward: 40, progress: count(s => s.byType.guardian ?? 0, 1) },
  { id: 'bestiary', title: 'Kenner der Schatten', desc: 'Besiege jede Gegnerart einmal.', reward: 60,
    progress: count(s => BESTIARY.filter(b => (s.byType[b.type] ?? 0) > 0).length, BESTIARY.length) },
  { id: 'redeemer', title: 'Erlöser', desc: 'Besiege den Tyrannen der Leere.', reward: 100, progress: count(s => s.bossKills, 1) },
  { id: 'unbowed', title: 'Unbeugsam', desc: 'Besiege den Tyrannen auf „Schwer".', reward: 150, progress: count(s => s.bossKillsHard, 1) },
];

/** Achievements whose goal is reached but that aren't in `unlocked` yet. */
export function newlyUnlocked(s: GameStats, c: AchievementContext, unlocked: ReadonlySet<string>): AchievementDef[] {
  return ACHIEVEMENTS.filter(a => {
    if (unlocked.has(a.id)) return false;
    const [cur, goal] = a.progress(s, c);
    return goal > 0 && cur >= goal;
  });
}

/** "1 h 23 min" / "12 min" */
export function formatPlayTime(ms: number): string {
  const min = Math.floor(ms / 60000);
  const h = Math.floor(min / 60);
  return h > 0 ? `${h} h ${min % 60} min` : `${min} min`;
}
