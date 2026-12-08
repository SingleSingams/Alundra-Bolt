import { ZoneId, InventoryItem, LevelUpSkill, MaterialId, ZONES } from './constants';
import { isDifficulty, type DifficultyId } from './Difficulty';
import { emptyStats, parseStats, type GameStats } from './Achievements';
import { isItem, BAG_SIZE, type Item as LootItem, type ItemSlot } from './Loot';

export interface SaveData {
  hp: number;
  /** Current max HP (grows with the hp_up skill). */
  maxHp: number;
  zone: ZoneId;
  xp: number;
  level: number;
  savedAt: number;
  killedEnemies: string[];
  ngPlus: number;
  chosenSkills: LevelUpSkill[];
  openedSecrets: string[];
  questKills: number;
  questShieldFound: boolean;
  questBossKilled: boolean;
  materials: Partial<Record<MaterialId, number>>;
  /** side quest id → progress; -1 = completed & rewarded */
  sideQuests: Record<string, number>;
  /** ids of one-time story dialogs the player has already seen */
  seenStoryBeats: string[];
  // ── Stats (replaced the old 3-slot inventory) ──
  /** Flat melee bonus from sword upgrades (not from attack_up skills). */
  attackBonus: number;
  projectileDamage: number;
  shieldCharges: number;
  potions: number;
  /** Exact position in the saved zone; null = zone centre (legacy saves). */
  posX: number | null;
  posY: number | null;
  /** The boss stays dead once beaten (until NG+). */
  bossDefeated: boolean;
  gold: number;
  /** Collected song-shard ids (Liedfragmente). */
  collectedShards: string[];
  /** Side-quest rewards are paid on turn-in (-1 = ready to hand in,
   *  -2 = handed in). Older saves paid on completion: their -1 means
   *  "rewarded, thanks pending" and is migrated to -2. */
  questsV2: boolean;
  /** Worn gear and the bag (Loot.ts items). */
  equipment: Partial<Record<ItemSlot, LootItem>>;
  bag: LootItem[];
  /** Leicht / Normal / Schwer (Difficulty.ts) — chosen per slot. */
  difficulty: DifficultyId;
  /** run statistics + bestiary counts (Achievements.ts) */
  stats: GameStats;
  /** unlocked achievement ids */
  achievements: string[];
}

/** The pre-stats save shape (kept only for migration). */
interface LegacySaveFields {
  inventory?: InventoryItem[];
}

export interface SlotPreview {
  slot: number;
  level: number;
  zone: string;
  xp: number;
  savedAt: number;
  difficulty: DifficultyId;
}

const NUM_SLOTS = 3;
const slotKey = (slot: number) => `verdant-chronicles-save-${slot}`;

let _activeSlot = 0;

const defaults: SaveData = {
  hp: 6,
  maxHp: 6,
  zone: 'grasslands',
  xp: 0,
  level: 1,
  savedAt: 0,
  killedEnemies: [],
  ngPlus: 0,
  chosenSkills: [],
  openedSecrets: [],
  questKills: 0,
  questShieldFound: false,
  questBossKilled: false,
  materials: {},
  sideQuests: {},
  seenStoryBeats: [],
  attackBonus: 0,
  projectileDamage: 1,
  shieldCharges: 0,
  potions: 0,
  posX: null,
  posY: null,
  bossDefeated: false,
  gold: 0,
  collectedShards: [],
  questsV2: true,
  equipment: {},
  bag: [],
  difficulty: 'normal',
  stats: emptyStats(),
  achievements: [],
};

/** Difficulty picked for a new game, until its first save is written. */
let _pendingDifficulty: DifficultyId = 'normal';

function parseSlot(slot: number): SaveData | null {
  try {
    const raw = localStorage.getItem(slotKey(slot));
    if (!raw) return null;
    const p = JSON.parse(raw) as Partial<SaveData> & LegacySaveFields;
    // Legacy saves stored items in a 3-slot inventory; migrate them to stats.
    const legacyInv = Array.isArray(p.inventory) ? p.inventory : [];
    return {
      hp: p.hp ?? defaults.hp,
      maxHp: p.maxHp ?? defaults.maxHp,
      zone: p.zone ?? defaults.zone,
      xp: p.xp ?? defaults.xp,
      level: p.level ?? defaults.level,
      savedAt: p.savedAt ?? defaults.savedAt,
      killedEnemies: p.killedEnemies ?? defaults.killedEnemies,
      ngPlus: p.ngPlus ?? defaults.ngPlus,
      chosenSkills: (p as Partial<SaveData>).chosenSkills ?? defaults.chosenSkills,
      openedSecrets: (p as Partial<SaveData>).openedSecrets ?? defaults.openedSecrets,
      questKills: p.questKills ?? defaults.questKills,
      questShieldFound: p.questShieldFound ?? defaults.questShieldFound,
      questBossKilled: p.questBossKilled ?? defaults.questBossKilled,
      materials: p.materials ?? defaults.materials,
      sideQuests: p.questsV2 ? (p.sideQuests ?? {})
        : Object.fromEntries(Object.entries(p.sideQuests ?? {}).map(([k, v]) => [k, v === -1 ? -2 : v])),
      seenStoryBeats: p.seenStoryBeats ?? defaults.seenStoryBeats,
      attackBonus: p.attackBonus ?? legacyInv.filter(i => i === 'sword_upgrade').length * 2,
      projectileDamage: p.projectileDamage ?? defaults.projectileDamage,
      shieldCharges: p.shieldCharges ?? defaults.shieldCharges,
      potions: p.potions ?? legacyInv.filter(i => i === 'potion').length,
      posX: p.posX ?? defaults.posX,
      posY: p.posY ?? defaults.posY,
      bossDefeated: p.bossDefeated ?? defaults.bossDefeated,
      gold: p.gold ?? defaults.gold,
      collectedShards: p.collectedShards ?? defaults.collectedShards,
      questsV2: true,
      equipment: Object.fromEntries(Object.entries(p.equipment ?? {})
        .filter(([slot, it]) => isItem(it) && (it as LootItem).slot === slot)) as Partial<Record<ItemSlot, LootItem>>,
      bag: Array.isArray(p.bag) ? p.bag.filter(isItem).slice(0, BAG_SIZE) : [],
      difficulty: isDifficulty(p.difficulty) ? p.difficulty : defaults.difficulty,
      stats: parseStats(p.stats),
      achievements: Array.isArray(p.achievements) ? p.achievements.filter((a): a is string => typeof a === 'string') : [],
    };
  } catch {
    return null;
  }
}

export const SaveSystem = {
  setSlot(slot: number): void {
    _activeSlot = slot;
  },

  getSlot(): number {
    return _activeSlot;
  },

  /** New game: the difficulty to start with (the slot has no save yet). */
  setPendingDifficulty(d: DifficultyId): void {
    _pendingDifficulty = isDifficulty(d) ? d : 'normal';
  },

  getPendingDifficulty(): DifficultyId {
    return _pendingDifficulty;
  },

  save(data: SaveData): void {
    try {
      localStorage.setItem(slotKey(_activeSlot), JSON.stringify(data));
    } catch {
      // localStorage unavailable
    }
  },

  load(): SaveData | null {
    return parseSlot(_activeSlot);
  },

  clear(): void {
    try {
      localStorage.removeItem(slotKey(_activeSlot));
    } catch {
      // ignore
    }
  },

  exists(): boolean {
    try {
      return localStorage.getItem(slotKey(_activeSlot)) !== null;
    } catch {
      return false;
    }
  },

  clearSlot(slot: number): void {
    try {
      localStorage.removeItem(slotKey(slot));
    } catch {
      // ignore
    }
  },

  listSlots(): (SlotPreview | null)[] {
    return Array.from({ length: NUM_SLOTS }, (_, i) => {
      const data = parseSlot(i);
      if (!data) return null;
      return {
        slot: i,
        level: data.level,
        zone: ZONES[data.zone]?.name ?? data.zone,
        xp: data.xp,
        savedAt: data.savedAt,
        difficulty: data.difficulty,
      };
    });
  },
};
