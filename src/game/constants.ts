export const TILE_SIZE = 32;
// Compact zones (44x44 tiles = 1408px): shorter empty stretches between
// points of interest. Zone data was authored for 60x60 and scaled towards
// the centre by 0.73 when the map shrank.
export const MAP_WIDTH = 44;
export const MAP_HEIGHT = 44;

export const PLAYER_SPEED = 160;

// ─── Dodge roll (replaces the old cosmetic jump) ─────────────────────────────
export const DODGE_DURATION = 320;      // ms of rolling (i-frames for the whole roll)
export const DODGE_SPEED = 340;         // px/s during the roll
export const DODGE_COOLDOWN = 900;      // ms between rolls
export const DODGE_COOLDOWN_SKILLED = 500; // with the 'dash' skill
export const DODGE_SPEED_SKILLED = 408; // +20% distance with the 'dash' skill

export const MAX_HP = 6;
export const HEART_HEAL_AMOUNT = 2;
export const POTION_HEAL_AMOUNT = 4;

export const CAMERA_LERP = 0.17; // tight follow: the hero stays centred instead of drifting

export const TILE_VARIANTS = 5;

export const WORLD_WIDTH = MAP_WIDTH * TILE_SIZE;
export const WORLD_HEIGHT = MAP_HEIGHT * TILE_SIZE;

export const ATTACK_DURATION = 240;   // longer active window = hits connect
export const ATTACK_COOLDOWN = 450;   // snappier swings on touch
export const ATTACK_ZONE_WIDTH = 56;
export const ATTACK_ZONE_HEIGHT = 48;
export const ATTACK_OFFSET = 28;
export const ATTACK_DAMAGE = 2;
/** On attack press, the swing snaps towards the nearest enemy in this range. */
export const MELEE_SNAP_RANGE = 90;
export const PROJECTILE_DAMAGE = 1;
export const ATTACK_BUFFER_MS = 150;    // presses during cooldown are queued

// ─── Combo, fury & skills (Diablo-style action) ─────────────────────────────
/** 3-hit combo: two quick slashes and a heavy finisher. Per step: active
 *  window, time until the next swing may start, damage multiplier, and how
 *  hard the hit pushes (quick hits barely nudge, so enemies stay in reach). */
export const COMBO_STEPS = [
  { duration: 160, cooldown: 215, dmg: 1.0, knock: 0.3, zoneScale: 1.0 },
  { duration: 160, cooldown: 215, dmg: 1.0, knock: 0.3, zoneScale: 1.0 },
  { duration: 250, cooldown: 340, dmg: 1.8, knock: 1.5, zoneScale: 1.35 },
] as const;
/** After a swing ends, the next press within this window continues the combo. */
export const COMBO_WINDOW_MS = 650;
export const CRIT_CHANCE_BASE = 0.08;
export const CRIT_MULT = 1.75;
export const FURY_MAX = 100;
export const FURY_PER_HIT = 7;
export const FURY_PER_FINISHER = 12;
/** Rolling through a telegraphed strike at the last moment. */
export const FURY_PERFECT_DODGE = 25;
/** …and the next sword hit within this window is a sure crit. */
export const PERFECT_DODGE_CRIT_MS = 2500;
export const FURY_PER_BOLT = 3;
export const FURY_DECAY_DELAY_MS = 3500;
export const FURY_DECAY_PER_S = 8;
/** Life orbs drop from kills and heal on touch (D4 health globes). */
export const LIFE_ORB_CHANCE = 0.1; // × Difficulty orbs
export const LIFE_ORB_HEAL = 2;
export const LIFE_ORB_LIFETIME_MS = 25000;

// ─── Packs & elites ─────────────────────────────────────────────────────────
/** Companions per pack leader [min,max] and the chance a leader is an elite. */
export const PACK_BY_ZONE: Record<ZoneId, { minions: [number, number]; eliteChance: number }> = {
  lakeside:         { minions: [0, 1], eliteChance: 0.12 },
  grasslands:       { minions: [0, 0], eliteChance: 0 },
  forest:           { minions: [1, 2], eliteChance: 0.18 },
  dungeon:          { minions: [1, 1], eliteChance: 0.22 },
  dungeon_interior: { minions: [1, 2], eliteChance: 0.25 },
  boss_room:        { minions: [0, 0], eliteChance: 0 },
};
/** Enemy types that come in packs; companions of shooters/shield-bearers are plain fighters. */
export const PACK_TYPES = ['basic', 'ranger', 'speedrunner', 'shielder', 'wolf', 'crab'] as const;
export type EliteAffix = 'swift' | 'armored' | 'burning';
export const ELITE_AFFIXES: Record<EliteAffix, { m: string; f: string; color: number }> = {
  swift:   { m: 'Flinker',     f: 'Flinke',     color: 0x38bdf8 },
  armored: { m: 'Gepanzerter', f: 'Gepanzerte', color: 0xa8a29e },
  burning: { m: 'Brennender',  f: 'Brennende',  color: 0xf97316 },
};
const ENEMY_NAMES: Record<string, { name: string; fem?: boolean }> = {
  basic: { name: 'Goblin' }, ranger: { name: 'Schütze' }, speedrunner: { name: 'Ratte', fem: true },
  shielder: { name: 'Ork' }, wolf: { name: 'Schattenwolf' }, crab: { name: 'Schlickkrebs' },
};
/** "Flinker Goblin", "Brennende Ratte", … */
export function eliteName(type: string, affix: EliteAffix): string {
  const n = ENEMY_NAMES[type] ?? { name: 'Schatten' };
  return `${n.fem ? ELITE_AFFIXES[affix].f : ELITE_AFFIXES[affix].m} ${n.name}`;
}
/** Reward multipliers by rank (XP and gold). */
export const RANK_REWARD = { minion: 0.5, normal: 1, elite: 3 } as const;

export type CombatSkillId = 'whirlwind' | 'charge' | 'slam';
export interface CombatSkill {
  id: CombatSkillId;
  label: string;
  /** keyboard key shown on the skill bar (like Diablo: 1/2/3; E stays the potion) */
  key: string;
  cost: number;
  cooldownMs: number;
  desc: string;
}
export const COMBAT_SKILLS: CombatSkill[] = [
  { id: 'whirlwind', label: 'Wirbelwind', key: '1', cost: 35, cooldownMs: 3500, desc: 'Drehst dich mit gezogenem Schwert — Schaden rundum, du kannst dabei laufen.' },
  { id: 'charge', label: 'Sturmangriff', key: '2', cost: 20, cooldownMs: 2500, desc: 'Sprintest durch die Gegner hindurch und wirfst sie zur Seite.' },
  { id: 'slam', label: 'Erdstoß', key: '3', cost: 30, cooldownMs: 5000, desc: 'Schlägst auf den Boden — alle Gegner in der Nähe sind kurz betäubt.' },
];

/** Fury + skill cooldowns for the HUD/touch buttons (pushed ~10x/s). */
export interface CombatState {
  fury: number;
  /** 100, 150 with the Blutrausch aspect */
  furyMax: number;
  skills: Array<{ id: CombatSkillId; cdLeft: number; cdTotal: number; affordable: boolean }>;
}
export const BOW_COOLDOWN = 900;

// Combat feel
export const ENEMY_KNOCKBACK_SPEED = 220;  // px/s applied to an enemy on hit
export const ENEMY_KNOCKBACK_MS = 140;
export const ENEMY_STUN_MS = 180;          // AI pause after being hit
export const PLAYER_PUSHBACK_SPEED = 170;  // px/s away from the damage source
export const PLAYER_PUSHBACK_MS = 150;
export const AIM_ASSIST_RANGE = 400;       // px
export const AIM_ASSIST_CONE_DEG = 30;     // ± degrees around the facing

// ─── Progression (XP) ───────────────────────────────────────────────────────
// Balanced for packs (~3× the enemies of the early game), 23 side quests and
// ~60 minutes of play: level 2 after a few minutes of fighting, a level-up
// every ~5–8 minutes after that, level 10 only for players who clear (nearly)
// everything. Progression.test.ts re-computes the pace of a whole run.
export const XP_PER_ENEMY = 3;
export const XP_PER_BOSS = 120;

// Combo XP bonus tiers (checked highest-first). The combo counts HITS — skills
// tick several times per second — so this stays a small bonus (it used to be
// ×3 at 10 hits, which made one Wirbelwind worth a level).
export const COMBO_XP_MULT: Array<{ min: number; mult: number }> = [
  { min: 30, mult: 1.25 },
  { min: 15, mult: 1.1 },
];

// Base XP per enemy type on kill (× rank × zone, see killXp)
export const XP_BY_ENEMY_TYPE: Record<string, number> = {
  basic:        3,
  ranger:       4,
  shielder:     4,
  speedrunner:  3,
  dragon:       12,
  'dragon-red': 16,
  wolf:         3,
  guardian:     30,
  crab:         3,
};
/** Pack companions are many and weak, elites rare and dangerous. */
export const XP_BY_RANK = { minion: 0.4, normal: 1, elite: 3 } as const;
/** Deeper zones pay more per kill (their enemies are tougher). */
export const ZONE_XP_MULT: Record<ZoneId, number> = {
  lakeside: 1, grasslands: 1, forest: 1, dungeon: 1.6, dungeon_interior: 2.2, boss_room: 2.6,
};
/** XP for one kill (at least 1). */
export function killXp(type: string | undefined, rank: keyof typeof XP_BY_RANK, zone: ZoneId): number {
  const base = XP_BY_ENEMY_TYPE[type ?? ''] ?? XP_PER_ENEMY;
  return Math.max(1, Math.round(base * XP_BY_RANK[rank] * ZONE_XP_MULT[zone]));
}
export const MAX_LEVEL = 10;
// Cumulative XP thresholds to reach levels 2–10 (steps 40, 70, 100, 130, 150 … 230)
export const XP_THRESHOLDS = [40, 110, 210, 340, 490, 660, 850, 1060, 1290] as const;

/** Painted enemy sheets: [idle, walk ×ENEMY_WALK_FRAMES, attack ×ENEMY_ATTACK_FRAMES] */
export const ENEMY_WALK_FRAMES = 8;
export const ENEMY_ATTACK_FRAMES = 6;
/** Enemy sprites painted looking left (the rest look right): their facing flip is inverted. */
export const ENEMY_FACES_LEFT: readonly string[] = ['enemy-goblin', 'enemy-orc'];
export const ENEMY_MAX_HP = 4;
/** Short: melee swings are de-duplicated per swing (swing id), this only
 *  stops a bolt and a slash from double-dipping in the same instant. */
export const ENEMY_HIT_INVULN_MS = 110;
export const ENEMY_FLASH_MS = 55;
export const CHEST_DROP_CHANCE = 0.5;
export const HAZARD_DAMAGE_INTERVAL = 1000;

/**
 * Enemies scale with the ZONE, not the player level — leveling up must make
 * the game easier, and each zone is a readable difficulty step.
 * NG+ multipliers stack on top.
 */
/**
 * Boss HP follows Kael's sword damage when the fight starts: a flat 30 fell
 * to one or two blows once gear and skills stacked up (15–30 damage per swing
 * at level 7). Stronger builds still win faster — roughly 37 sword hits at
 * 4 damage, 26 at 8, 20 at 16 — but the fight never ends in one blow. NG+
 * adds half again per cycle.
 */
export const BOSS_BASE_HP = 120;
export const BOSS_HP_PER_DAMAGE = 20;
export function bossMaxHp(attackDamage: number, ngPlus = 0): number {
  const dmg = Math.max(1, attackDamage);
  return Math.round((BOSS_BASE_HP + BOSS_HP_PER_DAMAGE * dmg) * (1 + 0.5 * Math.max(0, ngPlus)));
}
/** Phase thresholds (share of max HP). Phase 3 now comes in every run. */
export const BOSS_PHASE2_AT = 0.6;
export const BOSS_PHASE3_AT = 0.25;

/**
 * hpMult × ENEMY_MAX_HP = a normal enemy's health; contactDamage = the zone's
 * base hit (half hearts) that EnemyAttacks multiplies per strike. Health grows
 * steeply with the zone because Kael's sword does too (gear tier + skills):
 * the old 1.0–2.0 range let a geared Kael one-shot everything past the
 * village. EnemyScaling.test pins 2–5 hits for the sword expected per zone.
 */
export const ENEMY_SCALE_BY_ZONE: Record<ZoneId, { hpMult: number; contactDamage: number }> = {
  lakeside:         { hpMult: 1.25, contactDamage: 1 },
  grasslands:       { hpMult: 1.0,  contactDamage: 1 },
  forest:           { hpMult: 3.0,  contactDamage: 2 },
  dungeon:          { hpMult: 4.5,  contactDamage: 3 },
  dungeon_interior: { hpMult: 6.5,  contactDamage: 4 },
  boss_room:        { hpMult: 8.0,  contactDamage: 5 },
};
/** Tougher kinds on top of the zone's health (dragons, crabs, the guardian). */
export const ENEMY_TYPE_HP: Partial<Record<string, number>> = {
  dragon: 1.5, 'dragon-red': 2, crab: 1.5, guardian: 3.5,
};
/** After a potion, the next one works only after this pause. */
export const POTION_COOLDOWN_MS = 5000;
/** Grace after taking a hit (was 1.5 s — too long once several enemies strike). */
export const PLAYER_HIT_INVULN_MS = 1000;

/** Every named NPC's own painted sprite sheet (public/assets/<key>.webp). */
export const NPC_SPRITE_KEYS = [
  'npc-mira', 'npc-elara', 'npc-torvin', 'npc-magnus', 'npc-bram', 'npc-aldric',
  'npc-theron', 'npc-lina', 'npc-finn', 'npc-soldier', 'npc-arwen', 'npc-selin',
  'npc-knight', 'npc-yara',
  // village (Schritt 1)
  'npc-hilde', 'npc-jorin', 'npc-tim', 'npc-ella', 'npc-liras', 'npc-ole', 'npc-agnes', 'npc-brann',
  // forest (Schritt 2)
  'npc-rowan', 'npc-morla', 'npc-pim', 'npc-jasper',
  // Silberufer (Schritt 3)
  'npc-gerold', 'npc-wenna', 'npc-nele', 'npc-brida',
] as const;

/** Painted village animals (single images; motion is procedural, Critter.ts). */
export const ANIMAL_KEYS = ['animal-hen', 'animal-cat', 'animal-dog', 'animal-sheep', 'animal-duck'] as const;

/**
 * Painted world-dressing props (WorldDressing.ts). `width` is the in-game
 * display width in world px; `block` is an optional collision footprint
 * (w, h in px) at the prop's base — props without one are walk-through
 * ground cover.
 */
export interface DressingSpec { width: number; block?: [number, number] }
export const DRESSING: Record<string, DressingSpec> = {
  'decor-grass-tuft':   { width: 34 },
  'decor-tall-grass':   { width: 62 },
  'decor-flowers-blue': { width: 36 },
  'decor-mushrooms':    { width: 30 },
  'decor-fern':         { width: 48 },
  'decor-bones':        { width: 40 },
  'decor-rubble':       { width: 70 },
  'decor-fence':        { width: 64, block: [60, 10] },
  'decor-well':         { width: 58, block: [48, 22] },
  'decor-haybales':     { width: 60, block: [52, 18] },
  'decor-cart':         { width: 86, block: [64, 20] },
  'decor-lantern':      { width: 22, block: [10, 8] },
  'decor-crates':       { width: 60, block: [52, 18] },
  'decor-ruin-pillar':  { width: 76, block: [44, 18] },
  'decor-statue':       { width: 40, block: [30, 16] },
  'decor-gravestone':   { width: 26, block: [22, 8] },
  'decor-crystals':     { width: 46, block: [34, 14] },
  'decor-brazier':      { width: 26, block: [18, 10] },
  'decor-void-crystal': { width: 56, block: [40, 16] },
  'decor-signpost':     { width: 42 },
  // Schritt 2 — the hunters' camp and the old forest
  'decor-tent':          { width: 74, block: [58, 22] },
  'decor-pier':          { width: 112 },
  'decor-reeds':         { width: 50 },
  'decor-hunting-stand': { width: 58, block: [42, 18] },
  'decor-fairy-ring':    { width: 116 },
  'decor-forest-shrine': { width: 46, block: [34, 14] },
};
export const DRESSING_KEYS = Object.keys(DRESSING);

/**
 * Hero walk cycles (knight-walk.webp, built by scripts/build-walk-sheet.mjs
 * from AI walk videos): one row per view (3/4 side, front, back, true
 * profile), HERO_WALK_FRAMES frames per stride
 * cycle plus an idle frame in the last column. Feet at y=224, centred.
 */
export const HERO_VIEWS = ['side', 'front', 'back', 'profile'] as const;
export type HeroView = typeof HERO_VIEWS[number];
export const HERO_WALK_FRAMES = 12;
/** Walk-sheet frame size (wide enough for the profile's cape + sword). */
export const HERO_WALK_FRAME_W = 312;
export const HERO_WALK_FRAME_H = 256;
/**
 * Playback speed per view at full walking speed (scaled by pace). In profile
 * the feet travel sideways on screen, so that cycle runs faster to keep foot
 * sliding low; front/back/3/4 hide the stride length and read fine slower.
 */
export const HERO_WALK_FPS: Record<HeroView, number> = { side: 18, front: 18, back: 18, profile: 26 };

/**
 * Directional sword strikes (knight-attacks.webp, scripts/build-attack-sheet.mjs
 * from AI slash videos): one row per view, wind-up -> strike -> follow-through.
 * 512x384 frames, feet at (256, 336) = the same normalised origin (0.5, 0.875)
 * as the walk sheet. Played over ATTACK_DURATION.
 */
export const HERO_ATTACK_VIEWS = ['profile', 'front', 'back'] as const;
export type HeroAttackView = typeof HERO_ATTACK_VIEWS[number];
export const HERO_ATTACK_FRAMES = 7;
export const HERO_ATTACK_FRAME_W = 512;
export const HERO_ATTACK_FRAME_H = 384;

/** Hard cap for max HP (hp_up skill): 6 hearts. */
/** 6 hearts from skills/quests, up to 10 with "Leben" on gear. */
export const MAX_HP_CAP = 20;

/**
 * Tiles inside this band around the horizontal centre line never get a
 * blocking object: west exit → spawn → east exit stays walkable in every
 * layout, so no run can be bricked by random rocks.
 */
export const CORRIDOR_HALF_TILES = 1;

export function isInCorridor(ty: number): boolean {
  return Math.abs(ty - Math.floor(MAP_HEIGHT / 2)) <= CORRIDOR_HALF_TILES;
}
export const CHEST_INTERACT_RADIUS = 44;

export const GAME_EVENTS = {
  HP_CHANGE: 'hp-change',
  PLAYER_JUMP: 'player-jump',
  PLAYER_LAND: 'player-land',
  PLAYER_ATTACK: 'player-attack',
  PLAYER_DAMAGED: 'player-damaged',
  INVENTORY_CHANGE: 'inventory-change',
  CHEST_PROXIMITY: 'chest-proximity',
  ZONE_CHANGE: 'zone-change',
  DIALOG_OPEN: 'dialog-open',
  DIALOG_CLOSE: 'dialog-close',
  SAVE_LOADED: 'save-loaded',
  GAME_OVER: 'game-over',
  /** game → UI: the save's difficulty (on load and after a change) */
  DIFFICULTY_CHANGE: 'difficulty-change',
  /** UI → game: the player picked another difficulty (pause menu) */
  SET_DIFFICULTY: 'set-difficulty',
  SHIELD_BLOCK: 'shield-block',
  XP_CHANGE: 'xp-change',
  LEVEL_UP: 'level-up',
  MINIMAP_UPDATE: 'minimap-update',
  LOADING_PROGRESS: 'loading-progress',
  LOADING_COMPLETE: 'loading-complete',
  USE_POTION: 'use-potion',
  SHIELD_CHANGE: 'shield-change',
  BOSS_HP: 'boss-hp',
  LEVEL_UP_CHOICE: 'level-up-choice',
  LEVEL_UP_CHOSEN: 'level-up-chosen',
  VICTORY: 'victory',
  COMBO_CHANGE: 'combo-change',
  COMBAT_STATE: 'combat-state',
  INVENTORY_REQUEST: 'inventory-request',
  INVENTORY_UPDATE: 'inventory-update',
  INVENTORY_EQUIP: 'inventory-equip',
  INVENTORY_UNEQUIP: 'inventory-unequip',
  INVENTORY_SALVAGE: 'inventory-salvage',
  INVENTORY_CLOSE: 'inventory-close',
  /** a new item went into the bag (HUD dot) */
  LOOT_NEW: 'loot-new',
  QUEST_UPDATE: 'quest-update',
  QUEST_COMPLETE: 'quest-complete',
  SIDE_QUESTS_UPDATE: 'side-quests-update',
  SHOP_OPEN: 'shop-open',
  GOLD_CHANGE: 'gold-change',
  SHOP_BUY: 'shop-buy',
  SHOP_CLOSE: 'shop-close',
  CRAFT_OPEN: 'craft-open',
  CRAFT: 'craft',
  CRAFT_CLOSE: 'craft-close',
  /** UI → game: Torvin refines / re-rolls an equipped item ({ slot, action }) */
  FORGE_ITEM: 'forge-item',
  /** UI → game: the Erfolge screen opened; game → UI: its data */
  ACHIEVEMENTS_REQUEST: 'achievements-request',
  ACHIEVEMENTS_UPDATE: 'achievements-update',
  /** game → UI: Kael touched an awakened waystone ({ options: [{ zone, name }] }) */
  TRAVEL_OPEN: 'travel-open',
  /** UI → game: travel to that zone's waystone / close without travelling */
  TRAVEL_TO: 'travel-to',
  TRAVEL_CLOSE: 'travel-close',
  /** game → UI: zones whose waystone is awake (the map's fast-travel list) */
  WAYSTONES_UPDATE: 'waystones-update',
  /** React → game: save right now (pause menu → main menu). */
  SAVE_REQUEST: 'save-request',
  MATERIALS_CHANGE: 'materials-change',
  /** React → Phaser: minimap panel visibility (gates the 10 Hz minimap emit). */
  MAP_OPEN: 'map-open',
  ZONE_BANNER: 'zone-banner',
  OBJECTIVE_UPDATE: 'objective-update',
  MAP_CLOSE: 'map-close',
  /** Phaser → React: what the context-interact touch button should offer
   *  ('npc' | 'chest' | 'node' | null). */
  INTERACT_AVAILABLE: 'interact-available',
} as const;

// ─── Crafting ────────────────────────────────────────────────────────────────

export type MaterialId = 'wood' | 'stone' | 'herb' | 'ore' | 'essence';

export interface MaterialMeta {
  id: MaterialId;
  label: string;
  icon: string;
}

export const MATERIALS: Record<MaterialId, MaterialMeta> = {
  wood:    { id: 'wood',    label: 'Holz',    icon: '🪵' },
  stone:   { id: 'stone',   label: 'Stein',   icon: '🪨' },
  herb:    { id: 'herb',    label: 'Kraut',   icon: '🌿' },
  ore:     { id: 'ore',     label: 'Erz',     icon: '💎' },
  essence: { id: 'essence', label: 'Essenz',  icon: '✨' },
};

export const MATERIAL_IDS = Object.keys(MATERIALS) as MaterialId[];

export type CraftStation = 'forge' | 'alchemy';

export type RecipeOutput =
  | 'potion'
  | 'sword_upgrade'
  | 'shield_charge'
  | 'projectile_upgrade'
  | 'heal_2'
  | 'heal_full';

export interface Recipe {
  id: string;
  station: CraftStation;
  label: string;
  desc: string;
  icon: string;
  cost: Partial<Record<MaterialId, number>>;
  output: RecipeOutput;
}

export const RECIPES: Recipe[] = [
  // Schmiede (Torvin)
  { id: 'sharpen_sword',  station: 'forge',   label: 'Schwert schärfen',   desc: '+2 Nahkampfschaden (dauerhaft)', icon: '⚔️', cost: { ore: 3, wood: 2 },    output: 'sword_upgrade' },
  { id: 'forge_shield',   station: 'forge',   label: 'Schildladung',       desc: '+1 Schild-Ladung',               icon: '🛡️', cost: { stone: 4, ore: 1 },   output: 'shield_charge' },
  { id: 'arcane_arrows',  station: 'forge',   label: 'Arkane Geschosse',   desc: '+1 Projektilschaden (dauerhaft)', icon: '⚡', cost: { ore: 2, essence: 2 }, output: 'projectile_upgrade' },
  // Alchemie (Elara)
  { id: 'brew_potion',    station: 'alchemy', label: 'Heiltrank brauen',   desc: 'Trank für den Rucksack (+4 HP)', icon: '🧪', cost: { herb: 2 },            output: 'potion' },
  { id: 'heart_brew',     station: 'alchemy', label: 'Herzenswärmer',      desc: '+2 HP sofort',                   icon: '❤️', cost: { herb: 1, wood: 1 },   output: 'heal_2' },
  { id: 'elixir',         station: 'alchemy', label: 'Großes Elixier',     desc: 'Volle Heilung sofort',           icon: '🌟', cost: { herb: 3, essence: 2 }, output: 'heal_full' },
];

/** Resource node spawn counts per zone (kind → count). */
export const RESOURCE_NODE_COUNTS: Record<ZoneId, Partial<Record<Exclude<MaterialId, 'essence'>, number>>> = {
  lakeside:         { wood: 5, herb: 4, stone: 2 },
  grasslands:       { herb: 5, wood: 4, stone: 2 },
  forest:           { wood: 6, herb: 4, stone: 3 },
  dungeon:          { stone: 5, ore: 3 },
  dungeon_interior: { ore: 5, stone: 3 },
  boss_room:        {},
};

export const RESOURCE_RESPAWN_MS = 15000;
/** Each node yields 2-3 harvests before depleting (less grind). */
export const RESOURCE_NODE_CHARGES_MIN = 2;
export const RESOURCE_NODE_CHARGES_MAX = 3;
/** Total collectible song shards (Liedfragmente). */
export const TOTAL_SONG_SHARDS = 6;
export const RESOURCE_INTERACT_RADIUS = 40;
/** Chance that a defeated enemy leaves behind magical essence. */
export const ESSENCE_DROP_CHANCE = 0.35;

// ─── Side quests ─────────────────────────────────────────────────────────────
// Definitions (with their mini-story dialogs) live in StoryScript.ts.

export interface SideQuestState {
  id: string;
  title: string;
  progress: number;
  goal: number;
  /** handed in (reward received) */
  done: boolean;
  /** goal reached — hand it in at `returnTo` */
  ready: boolean;
  /** who to talk to next when ready (giver, or the recipient of a message) */
  returnTo?: string;
}

/** Quest marker over an NPC: new task, ready to hand in, or in progress. */
export type QuestMarker = 'offer' | 'turnin' | 'active';

export type ShopItemId = 'heal_potion' | 'shield_charge' | 'heart' | 'projectile_upgrade';

export interface ShopItem {
  id: ShopItemId;
  label: string;
  desc: string;
  goldCost: number;
  icon: string;
}

export const SHOP_ITEMS: ShopItem[] = [
  { id: 'heart',             label: 'Herz-Trank',        desc: '+2 HP sofort',               goldCost: 8,  icon: '❤️' },
  { id: 'heal_potion',       label: 'Heiltrank',          desc: '+1 Trank für den Rucksack', goldCost: 15, icon: '🧪' },
  { id: 'shield_charge',     label: 'Schild-Ladung',      desc: '+1 Schild-Ladung',           goldCost: 20, icon: '🛡️' },
  { id: 'projectile_upgrade',label: 'Projektilstärke',   desc: '+1 Projektilschaden',        goldCost: 45, icon: '⚡' },
];

// ─── Gold economy ─────────────────────────────────────────────────────────────
// XP only levels you up; GOLD buys things. Drops vary ±GOLD_DROP_VARIANCE.

export const GOLD_BY_ENEMY_TYPE: Record<string, number> = {
  speedrunner: 2,  // rat
  basic: 3,        // goblin
  ranger: 3,
  shielder: 5,     // orc
  dragon: 8,
  'dragon-red': 8,
  wolf: 3,
  guardian: 40,
  crab: 3,
};
export const GOLD_DROP_VARIANCE = 0.25;
export const GOLD_BOSS = 50;
export const GOLD_CHEST_MIN = 5;
export const GOLD_CHEST_MAX = 10;
export const GOLD_SHARD = 10;

export const NG_PLUS_HP_MULT = 1.5;
export const NG_PLUS_DAMAGE_MULT = 1.25;

export type LevelUpSkill = 'hp_up' | 'attack_up' | 'shield' | 'xp_boost' | 'speed_up' | 'double_shot' | 'vampire' | 'dash';

export interface LevelUpChoice {
  skills: LevelUpSkill[];
  chosen: LevelUpSkill[];
}

export const SKILL_DESCRIPTIONS: Record<LevelUpSkill, string> = {
  hp_up:       '+2 maximale HP',
  attack_up:   '+2 Nahkampfschaden',
  shield:      '+1 Schild-Ladung',
  xp_boost:    '+60 XP sofort',
  speed_up:    '+15% Bewegungsgeschwindigkeit',
  double_shot: 'Bogen feuert 2 Projektile im Fächer',
  vampire:     'Trefferheilung +1 HP (max. alle 3s)',
  dash:        'Meisterrolle: Ausweichrolle weiter & schneller bereit',
};

export const SKILL_SYNERGIES: Array<{
  requires: LevelUpSkill[];
  label: string;
  desc: string;
}> = [
  { requires: ['attack_up', 'attack_up'], label: 'Durchdringende Schüsse', desc: 'Projektile treffen 2 Feinde' },
  { requires: ['attack_up', 'shield'],    label: 'Parrier-Meister',        desc: 'Blocken gibt +3 XP' },
  { requires: ['xp_boost', 'hp_up'],      label: 'Heilsame Tränke',        desc: 'Tränke heilen +2 extra' },
  { requires: ['double_shot', 'attack_up'], label: 'Sturmschütze',          desc: 'Doppelschuss durchdringt 1 Feind' },
  { requires: ['vampire', 'hp_up'],         label: 'Lebenshunger',          desc: 'Trefferheilung +2 HP statt 1' },
];

export interface MinimapDot {
  nx: number;
  ny: number;
}

/** Fog-of-war chunk size in tiles (minimap exploration grid). */
export const MINIMAP_CHUNK_SIZE = 4;

export interface MinimapData {
  player: MinimapDot;
  /** Where the main quest wants you to go in this zone (if known). */
  objective?: MinimapDot | null;
  enemies: MinimapDot[];
  boss: MinimapDot | null;
  chests: MinimapDot[];
  /** Zone exits (always visible — the way out must be findable). */
  exits: MinimapDot[];
  /** NPCs; crafters/shops get their own color. */
  npcs: Array<MinimapDot & { crafter: boolean; quest?: QuestMarker }>;
  /** the zone's Wegkristall (awake = you can travel from/to it) */
  waystone?: MinimapDot & { awake: boolean };
  zone: ZoneId;
  exploredChunks: string[];
  /** labyrinth zones: 1 = wall per tile (row-major, `wallSize`²), closed gates, the key */
  walls?: Uint8Array | null;
  wallSize?: number;
  gates?: MinimapDot[];
  keyItem?: MinimapDot | null;
}

/** Screen-edge objective hint: where the main quest wants you to go. */
export interface ObjectiveInfo {
  label: string;
  /** World-space degrees from the player towards the target. */
  angleDeg: number;
  dist: number;
}

export type InventoryItem = 'heart' | 'sword_upgrade' | 'potion' | 'shield_fragment' | 'projectile_upgrade';

export type ZoneId = 'lakeside' | 'grasslands' | 'forest' | 'dungeon' | 'dungeon_interior' | 'boss_room';

export interface LootEntry { item: InventoryItem; weight: number; }

export const ZONE_LOOT_TABLE: Record<ZoneId, LootEntry[]> = {
  lakeside:         [{ item: 'heart', weight: 50 }, { item: 'potion', weight: 35 }, { item: 'sword_upgrade', weight: 15 }],
  grasslands:       [{ item: 'heart', weight: 50 }, { item: 'potion', weight: 30 }, { item: 'sword_upgrade', weight: 20 }],
  forest:           [{ item: 'heart', weight: 50 }, { item: 'potion', weight: 30 }, { item: 'sword_upgrade', weight: 20 }],
  dungeon:          [{ item: 'heart', weight: 30 }, { item: 'potion', weight: 30 }, { item: 'sword_upgrade', weight: 25 }, { item: 'shield_fragment', weight: 15 }],
  dungeon_interior: [{ item: 'potion', weight: 25 }, { item: 'sword_upgrade', weight: 30 }, { item: 'projectile_upgrade', weight: 30 }, { item: 'shield_fragment', weight: 15 }],
  boss_room:        [{ item: 'sword_upgrade', weight: 35 }, { item: 'projectile_upgrade', weight: 35 }, { item: 'shield_fragment', weight: 30 }],
};

export function rollLoot(table: LootEntry[]): InventoryItem {
  const total = table.reduce((s, e) => s + e.weight, 0);
  let r = Math.random() * total;
  for (const entry of table) {
    r -= entry.weight;
    if (r <= 0) return entry.item;
  }
  return table[table.length - 1].item;
}

export interface ZoneMeta {
  id: ZoneId;
  name: string;
  tint: number;
}

export const ZONES: Record<ZoneId, ZoneMeta> = {
  lakeside:          { id: 'lakeside',          name: 'Silberufer',       tint: 0xffffff },
  grasslands:        { id: 'grasslands',        name: 'Grasland',         tint: 0xffffff },
  forest:            { id: 'forest',            name: 'Wald',             tint: 0x78a878 },
  dungeon:           { id: 'dungeon',           name: 'Verlies-Eingang',  tint: 0x8a8a8a },
  dungeon_interior:  { id: 'dungeon_interior',  name: 'Verlies-Inneres',  tint: 0x606880 },
  boss_room:         { id: 'boss_room',         name: 'Bosskammer',       tint: 0x5a2850 },
};

/** West → east. The Silberufer is a side area west of the village. */
export const ZONE_ORDER: ZoneId[] = ['lakeside', 'grasslands', 'forest', 'dungeon', 'dungeon_interior', 'boss_room'];

export const TRANSITION_FADE_MS = 500;
/** No ambush at the door: generic enemies this close to where Kael arrives
 *  (zone entry, waystone travel, a loaded save) are left out of that visit. */
export const ARRIVAL_SAFE_RADIUS = 260;
export const TRANSITION_EDGE_TILES = 2;

export interface DialogPayload {
  npcName: string;
  lines: string[];
  /** Optional voice-over clip per line (same index as `lines`). */
  voice?: string[];
  portrait?: string;
  portraitColumns?: number; // columns in the pose sheet (3 for 3×2 sheets, 4 for 4×4 sheets)
}

export interface QuestState {
  /** Act title shown as the quest card header. */
  act?: string;
  label: string;
  /** Where/why — shown in the "Neues Ziel" toast and when tapping the card. */
  hint?: string;
  progress: number;
  goal: number;
}

export const ZONE_BOB_FREQ: Record<string, number> = {
  lakeside:         0.9,
  grasslands:       1.0,
  forest:           0.7,
  dungeon:          1.35,
  dungeon_interior: 1.6,
  boss_room:        1.9,
};
