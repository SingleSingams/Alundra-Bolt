/**
 * Loot & armor (Diablo-style): items with a slot, a rarity, rolled stats and
 * — for legendaries — an aspect that changes how a skill plays. Pure logic
 * (no Phaser), so it is unit-tested; MainScene drops items, the equipment
 * screen equips/salvages them and `gearStats` feeds the player's numbers.
 */
import type { ZoneId, MaterialId } from './constants';

export type ItemSlot = 'weapon' | 'helm' | 'chest' | 'gloves' | 'boots' | 'amulet';
export type Rarity = 'common' | 'magic' | 'rare' | 'legendary';
export type StatId = 'damage' | 'armor' | 'life' | 'atkSpeed' | 'crit' | 'moveSpeed' | 'fury';
export type AspectId = 'shockwave' | 'firetrail' | 'vortex' | 'bloodrage' | 'thorns' | 'song'
  | 'chainlight' | 'ward' | 'counter' | 'swiftroll' | 'executioner';

export interface Item {
  id: string;
  slot: ItemSlot;
  rarity: Rarity;
  name: string;
  /** item tier 1..6 (zone depth, +1 in NG+) */
  tier: number;
  stats: Partial<Record<StatId, number>>;
  aspect?: AspectId;
  /** times Torvin has refined it (shown as "+N") */
  forged?: number;
}

export const ITEM_SLOTS: ItemSlot[] = ['weapon', 'helm', 'chest', 'gloves', 'boots', 'amulet'];
export const SLOT_LABEL: Record<ItemSlot, string> = {
  weapon: 'Waffe', helm: 'Helm', chest: 'Brust', gloves: 'Handschuhe', boots: 'Stiefel', amulet: 'Amulett',
};
export const RARITY_LABEL: Record<Rarity, string> = {
  common: 'Gewöhnlich', magic: 'Magisch', rare: 'Selten', legendary: 'Legendär',
};
export const RARITY_COLOR: Record<Rarity, string> = {
  common: '#e7e5e4', magic: '#60a5fa', rare: '#facc15', legendary: '#fb923c',
};
export const RARITY_HEX: Record<Rarity, number> = {
  common: 0xe7e5e4, magic: 0x60a5fa, rare: 0xfacc15, legendary: 0xfb923c,
};
export const BAG_SIZE = 20;

/** How each stat reads on an item / in the summary. */
export const STAT_INFO: Record<StatId, { label: string; unit: '' | '%'; suffix: string }> = {
  damage:    { label: 'Schaden',          unit: '',  suffix: 'der Schärfe' },
  armor:     { label: 'Rüstung',          unit: '%', suffix: 'des Wächters' },
  life:      { label: 'Leben (½ Herzen)', unit: '',  suffix: 'des Lebens' },
  atkSpeed:  { label: 'Angriffstempo',    unit: '%', suffix: 'der Eile' },
  crit:      { label: 'Kritische Treffer', unit: '%', suffix: 'des Falken' },
  moveSpeed: { label: 'Lauftempo',        unit: '%', suffix: 'des Windes' },
  fury:      { label: 'Wut pro Treffer',  unit: '%', suffix: 'der Wut' },
};

/** Value range per stat at tier 1; scaled by tier. */
const STAT_BASE: Record<StatId, [number, number]> = {
  damage: [1, 1], armor: [3, 5], life: [1, 1], atkSpeed: [4, 6], crit: [2, 3], moveSpeed: [3, 4], fury: [8, 12],
};
const STAT_CAP_PER_ITEM: Record<StatId, number> = {
  damage: 6, armor: 14, life: 3, atkSpeed: 15, crit: 9, moveSpeed: 10, fury: 30,
};
/** Total caps after summing all gear (keeps the game winnable and sane). */
export const GEAR_CAPS: Record<StatId, number> = {
  damage: 18, armor: 50, life: 8, atkSpeed: 45, crit: 35, moveSpeed: 30, fury: 100,
};

/** The slot's own stat (always present) and what it may roll as extras. */
const SLOT_STATS: Record<ItemSlot, { implicit: StatId[]; pool: StatId[] }> = {
  weapon: { implicit: ['damage'], pool: ['atkSpeed', 'crit', 'fury', 'damage'] },
  helm:   { implicit: ['armor'], pool: ['life', 'crit', 'fury'] },
  chest:  { implicit: ['armor', 'life'], pool: ['armor', 'life', 'fury'] },
  gloves: { implicit: ['atkSpeed'], pool: ['crit', 'damage', 'armor'] },
  boots:  { implicit: ['moveSpeed'], pool: ['armor', 'life', 'atkSpeed'] },
  amulet: { implicit: ['crit'], pool: ['fury', 'damage', 'life', 'moveSpeed'] },
};

const BASE_NAMES: Record<ItemSlot, string[]> = {
  weapon: ['Rostiges Kurzschwert', 'Eisenschwert', 'Stahlklinge', 'Runenschwert', 'Klinge der Dämmerung', 'Klinge der Leere'],
  helm:   ['Lederkappe', 'Eisenhelm', 'Stahlhelm', 'Runenhelm', 'Helm der Dämmerung', 'Krone der Leere'],
  chest:  ['Lederwams', 'Kettenhemd', 'Plattenpanzer', 'Runenharnisch', 'Harnisch der Dämmerung', 'Panzer der Leere'],
  gloves: ['Lederhandschuhe', 'Eisenhandschuhe', 'Stahlhandschuhe', 'Runenhandschuhe', 'Griffe der Dämmerung', 'Griffe der Leere'],
  boots:  ['Lederstiefel', 'Eisenstiefel', 'Stahlstiefel', 'Runenstiefel', 'Stiefel der Dämmerung', 'Schritte der Leere'],
  amulet: ['Holzamulett', 'Kupferamulett', 'Silberamulett', 'Runenamulett', 'Amulett der Dämmerung', 'Auge der Leere'],
};

export const ASPECTS: Record<AspectId, { name: string; desc: string; slots: ItemSlot[] }> = {
  shockwave: { name: 'Echo des Ersten Ritters', desc: 'Der dritte Hieb jeder Kombo entfesselt eine Schockwelle um dich.', slots: ['weapon', 'gloves'] },
  firetrail: { name: 'Glutspur', desc: 'Sturmangriff hinterlässt eine Feuerspur, die Gegner verbrennt.', slots: ['boots', 'weapon'] },
  vortex:    { name: 'Auge des Sturms', desc: 'Wirbelwind zieht Gegner zu dir heran und reicht weiter.', slots: ['chest', 'amulet'] },
  bloodrage: { name: 'Blutrausch', desc: '+50 maximale Wut, Fähigkeiten kosten 20 % weniger.', slots: ['helm', 'amulet'] },
  thorns:    { name: 'Dornenpanzer', desc: 'Wer dich trifft, wird selbst getroffen (Schaden rundum).', slots: ['chest', 'helm'] },
  song:      { name: 'Lied von Aelindra', desc: '+30 % Schaden, solange du volle Gesundheit hast.', slots: ['amulet', 'weapon'] },
  chainlight:  { name: 'Kettenblitz', desc: 'Kritische Treffer springen als Blitz auf zwei weitere Gegner über.', slots: ['weapon', 'gloves'] },
  ward:        { name: 'Schutz der Ahnen', desc: 'Perfektes Ausweichen gibt eine Schild-Ladung (alle 8 s).', slots: ['helm', 'chest'] },
  counter:     { name: 'Konterklinge', desc: 'Nach perfektem Ausweichen trifft dein nächster Hieb dreifach.', slots: ['weapon', 'boots'] },
  swiftroll:   { name: 'Windläufer', desc: 'Die Ausweichrolle ist 40 % schneller wieder bereit.', slots: ['boots', 'chest'] },
  executioner: { name: 'Henkersbeil', desc: '+50 % Schaden gegen Gegner unter einem Drittel Gesundheit.', slots: ['weapon', 'amulet'] },
};

/** Zone → item tier (deeper = stronger). */
export const ZONE_TIER: Record<ZoneId, number> = {
  lakeside: 1, grasslands: 1, forest: 2, dungeon: 3, dungeon_interior: 4, boss_room: 5,
};

export type Rng = () => number;
const pick = <T>(arr: readonly T[], rng: Rng): T => arr[Math.floor(rng() * arr.length) % arr.length];
const between = (a: number, b: number, rng: Rng) => a + Math.floor(rng() * (b - a + 1));

let idCounter = 0;
const newId = (rng: Rng) => `it${Date.now().toString(36)}${(idCounter++).toString(36)}${Math.floor(rng() * 1e6).toString(36)}`;

/** Rarity weights; `boost` (0..3) shifts towards better items (elites, bosses). */
export function rollRarity(tier: number, rng: Rng, minRarity: Rarity = 'common', boost = 0): Rarity {
  const w: Record<Rarity, number> = {
    common: Math.max(10, 58 - tier * 6 - boost * 18),
    magic: 30 + boost * 4,
    rare: 9 + tier * 2 + boost * 8,
    legendary: 1.5 + tier * 0.8 + boost * 4,
  };
  const order: Rarity[] = ['common', 'magic', 'rare', 'legendary'];
  const min = order.indexOf(minRarity);
  const allowed = order.slice(min);
  const total = allowed.reduce((s, r) => s + w[r], 0);
  let x = rng() * total;
  for (const r of allowed) { x -= w[r]; if (x <= 0) return r; }
  return allowed[allowed.length - 1];
}

function rollStat(stat: StatId, tier: number, rng: Rng): number {
  const [lo, hi] = STAT_BASE[stat];
  const scale = 1 + (tier - 1) * 0.45;
  const v = between(Math.round(lo * scale), Math.round(hi * scale), rng);
  return Math.min(STAT_CAP_PER_ITEM[stat], Math.max(1, v));
}

const EXTRAS: Record<Rarity, number> = { common: 0, magic: 1, rare: 2, legendary: 2 };

/** Display name: legendaries by their aspect, others by tier + strongest extra. */
function itemName(slot: ItemSlot, rarity: Rarity, tier: number, stats: Partial<Record<StatId, number>>, aspect?: AspectId): string {
  if (aspect) return ASPECTS[aspect].name;
  const base = BASE_NAMES[slot][Math.max(1, Math.min(6, tier)) - 1];
  if (rarity === 'common') return base;
  const extras = (Object.keys(stats) as StatId[]).filter(s => !SLOT_STATS[slot].implicit.includes(s));
  return extras.length ? `${base} ${STAT_INFO[extras[0]].suffix}` : base;
}

/** A new item for `tier`. `slot`/`rarity` are rolled when not given. */
export function generateItem(tier: number, rng: Rng = Math.random, opts: { slot?: ItemSlot; rarity?: Rarity; minRarity?: Rarity; boost?: number } = {}): Item {
  const t = Math.max(1, Math.min(6, Math.round(tier)));
  const slot = opts.slot ?? pick(ITEM_SLOTS, rng);
  const rarity = opts.rarity ?? rollRarity(t, rng, opts.minRarity, opts.boost);
  const stats: Partial<Record<StatId, number>> = {};
  const add = (s: StatId) => { stats[s] = Math.min(STAT_CAP_PER_ITEM[s], (stats[s] ?? 0) + rollStat(s, t, rng)); };
  for (const s of SLOT_STATS[slot].implicit) add(s);
  const pool = [...SLOT_STATS[slot].pool];
  for (let i = 0; i < EXTRAS[rarity] && pool.length; i++) {
    const s = pool.splice(Math.floor(rng() * pool.length) % pool.length, 1)[0];
    add(s);
  }
  // better rarities roll a bit higher across the board
  if (rarity === 'rare' || rarity === 'legendary') {
    for (const s of Object.keys(stats) as StatId[]) stats[s] = Math.min(STAT_CAP_PER_ITEM[s], stats[s]! + (s === 'damage' || s === 'life' ? 0 : 1));
  }
  let aspect: AspectId | undefined;
  if (rarity === 'legendary') {
    const fits = (Object.keys(ASPECTS) as AspectId[]).filter(a => ASPECTS[a].slots.includes(slot));
    aspect = pick(fits, rng);
  }
  return { id: newId(rng), slot, rarity, name: itemName(slot, rarity, t, stats, aspect), tier: t, stats, aspect };
}

// ─── Torvin's forge: refine (tier +1) and re-roll the extra stats ──────────

export type ForgeAction = 'upgrade' | 'reroll';
export const FORGE_MAX_TIER = 6;
const FORGE_RARITY_MULT: Record<Rarity, number> = { common: 1, magic: 1.5, rare: 2, legendary: 3 };

export interface ForgeCost { gold: number; mats: Partial<Record<MaterialId, number>> }

/** What refining / re-rolling costs, or null when it can't be done. */
export function forgeCost(it: Item, action: ForgeAction): ForgeCost | null {
  const m = FORGE_RARITY_MULT[it.rarity];
  if (action === 'upgrade') {
    if (it.tier >= FORGE_MAX_TIER) return null;
    const mats: Partial<Record<MaterialId, number>> = { ore: it.tier, stone: Math.ceil(it.tier / 2) };
    if (it.rarity === 'rare' || it.rarity === 'legendary') mats.essence = it.rarity === 'legendary' ? 2 : 1;
    return { gold: Math.round(30 * it.tier * m), mats };
  }
  if (EXTRAS[it.rarity] === 0) return null; // nothing extra to re-roll
  return { gold: Math.round(20 * it.tier * m), mats: { essence: it.rarity === 'legendary' ? 2 : 1 } };
}

/** Refined: one tier up, every stat a step stronger (+25 %, at least +1). */
export function upgradeItem(it: Item): Item {
  if (it.tier >= FORGE_MAX_TIER) return it;
  const tier = it.tier + 1;
  const stats: Partial<Record<StatId, number>> = {};
  for (const [k, v] of Object.entries(it.stats) as Array<[StatId, number]>) {
    stats[k] = Math.min(STAT_CAP_PER_ITEM[k], v + Math.max(1, Math.round(v * 0.25)));
  }
  return { ...it, tier, stats, name: itemName(it.slot, it.rarity, tier, stats, it.aspect), forged: (it.forged ?? 0) + 1 };
}

/** Re-rolled: the slot's own stats stay, the extras are rolled anew at its tier. */
export function rerollItem(it: Item, rng: Rng = Math.random): Item {
  if (EXTRAS[it.rarity] === 0) return it;
  const implicit = SLOT_STATS[it.slot].implicit;
  const stats: Partial<Record<StatId, number>> = {};
  for (const s of implicit) if (it.stats[s] !== undefined) stats[s] = it.stats[s];
  // the slot's own stat keeps its value (it may hold a stacked extra), so the
  // new extras come from the other stats only
  const pool = SLOT_STATS[it.slot].pool.filter(s => !implicit.includes(s));
  for (let i = 0; i < EXTRAS[it.rarity] && pool.length; i++) {
    const s = pool.splice(Math.floor(rng() * pool.length) % pool.length, 1)[0];
    stats[s] = Math.min(STAT_CAP_PER_ITEM[s], (stats[s] ?? 0) + rollStat(s, it.tier, rng)
      + (it.rarity === 'rare' || it.rarity === 'legendary' ? (s === 'damage' || s === 'life' ? 0 : 1) : 0));
  }
  return { ...it, stats, name: itemName(it.slot, it.rarity, it.tier, stats, it.aspect) };
}

/** The slot's own stats (kept by a re-roll). */
export function implicitStats(slot: ItemSlot): StatId[] {
  return [...SLOT_STATS[slot].implicit];
}

export interface StatChange { stat: StatId; from: number; to: number }

/** What changed between two versions of an item (forge preview / result), in stat order. */
export function statChanges(before: Item, after: Item): StatChange[] {
  const keys = (Object.keys(STAT_INFO) as StatId[]).filter(k => before.stats[k] !== undefined || after.stats[k] !== undefined);
  return keys
    .map(stat => ({ stat, from: before.stats[stat] ?? 0, to: after.stats[stat] ?? 0 }))
    .filter(c => c.from !== c.to);
}

/** "Runenschwert der Eile +2" */
export function displayName(it: Item): string {
  return it.forged ? `${it.name} +${it.forged}` : it.name;
}

export interface GearStats {
  stats: Record<StatId, number>;
  aspects: Set<AspectId>;
}

/** Sum of everything equipped (capped). */
export function gearStats(equipped: Partial<Record<ItemSlot, Item>>): GearStats {
  const stats = { damage: 0, armor: 0, life: 0, atkSpeed: 0, crit: 0, moveSpeed: 0, fury: 0 } as Record<StatId, number>;
  const aspects = new Set<AspectId>();
  for (const it of Object.values(equipped)) {
    if (!it) continue;
    for (const [k, v] of Object.entries(it.stats) as Array<[StatId, number]>) stats[k] += v;
    if (it.aspect) aspects.add(it.aspect);
  }
  for (const k of Object.keys(stats) as StatId[]) stats[k] = Math.min(GEAR_CAPS[k], stats[k]);
  return { stats, aspects };
}

/** A rough single number to compare two items of the same slot. */
export function itemScore(it: Item): number {
  const w: Record<StatId, number> = { damage: 6, armor: 1, life: 4, atkSpeed: 0.8, crit: 1.4, moveSpeed: 0.8, fury: 0.3 };
  let s = 0;
  for (const [k, v] of Object.entries(it.stats) as Array<[StatId, number]>) s += v * w[k];
  return s + (it.aspect ? 12 : 0);
}

/** What salvaging returns (feeds Torvin's forge and Elara's alchemy). */
export function salvageYield(it: Item): Partial<Record<MaterialId, number>> {
  switch (it.rarity) {
    case 'common': return { stone: 1, wood: 1 };
    case 'magic': return { ore: 1, stone: 1 };
    case 'rare': return { ore: 2, essence: 1 };
    default: return { essence: 3, ore: 2 };
  }
}

/** Gold an item sells for... (kept simple: salvage instead). Display helper: "+12 % Rüstung". */
export function formatStat(stat: StatId, value: number): string {
  const info = STAT_INFO[stat];
  return `+${value}${info.unit === '%' ? ' %' : ''} ${info.label}`;
}

/** Minimal validation for items coming from a save. */
export function isItem(x: unknown): x is Item {
  const it = x as Item;
  return !!it && typeof it.id === 'string' && ITEM_SLOTS.includes(it.slot)
    && ['common', 'magic', 'rare', 'legendary'].includes(it.rarity) && typeof it.name === 'string'
    && typeof it.stats === 'object' && it.stats !== null;
}
