import { describe, it, expect, beforeEach } from 'vitest';
import { SaveSystem } from '../SaveSystem';
import { emptyStats } from '../Achievements';

import type { InventoryItem } from '../constants';

const FULL_SAVE = {
  hp: 4,
  maxHp: 8,
  zone: 'forest' as const,
  xp: 25,
  level: 3,
  savedAt: 1000,
  killedEnemies: ['grasslands:14,14', 'forest:30,14'],
  ngPlus: 0,
  chosenSkills: [] as import('../constants').LevelUpSkill[],
  openedSecrets: [] as string[],
  questKills: 0,
  questShieldFound: false,
  questBossKilled: false,
  materials: { wood: 2, herb: 1 } as Partial<Record<import('../constants').MaterialId, number>>,
  sideQuests: { elara_herbs: 1 } as Record<string, number>,
  seenStoryBeats: ['enter_forest'] as string[],
  attackBonus: 2,
  projectileDamage: 2,
  shieldCharges: 1,
  potions: 3,
  posX: 480 as number | null,
  posY: 512 as number | null,
  bossDefeated: false,
  gold: 25,
  collectedShards: ['shard_1'] as string[],
  questsV2: true,
  equipment: {} as import('../SaveSystem').SaveData['equipment'],
  bag: [] as import('../SaveSystem').SaveData['bag'],
  difficulty: 'hard' as const,
  stats: emptyStats(),
  achievements: [] as string[],
};

describe('SaveSystem', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('returns null when no save exists', () => {
    expect(SaveSystem.load()).toBeNull();
  });

  it('exists() returns false when no save', () => {
    expect(SaveSystem.exists()).toBe(false);
  });

  it('saves and loads all fields correctly', () => {
    SaveSystem.save(FULL_SAVE);
    const loaded = SaveSystem.load();
    expect(loaded).not.toBeNull();
    expect(loaded?.hp).toBe(4);
    expect(loaded?.zone).toBe('forest');
    expect(loaded?.maxHp).toBe(8);
    expect(loaded?.potions).toBe(3);
    expect(loaded?.attackBonus).toBe(2);
    expect(loaded?.posX).toBe(480);
    expect(loaded?.gold).toBe(25);
    expect(loaded?.xp).toBe(25);
    expect(loaded?.level).toBe(3);
    expect(loaded?.savedAt).toBe(1000);
  });

  it('exists() returns true after save', () => {
    SaveSystem.save(FULL_SAVE);
    expect(SaveSystem.exists()).toBe(true);
  });

  it('clear() removes the save', () => {
    SaveSystem.save(FULL_SAVE);
    SaveSystem.clear();
    expect(SaveSystem.load()).toBeNull();
    expect(SaveSystem.exists()).toBe(false);
  });

  it('uses defaults for missing fields on partial data', () => {
    localStorage.setItem('verdant-chronicles-save-0', JSON.stringify({ hp: 3 }));
    const loaded = SaveSystem.load();
    expect(loaded?.hp).toBe(3);
    expect(loaded?.zone).toBe('grasslands');
    expect(loaded?.potions).toBe(0);
    expect(loaded?.maxHp).toBe(6);
    expect(loaded?.posX).toBeNull();
    expect(loaded?.bossDefeated).toBe(false);
    expect(loaded?.xp).toBe(0);
    expect(loaded?.level).toBe(1);
    expect(loaded?.killedEnemies).toEqual([]);
  });

  it('saves and restores killedEnemies', () => {
    SaveSystem.save(FULL_SAVE);
    const loaded = SaveSystem.load();
    expect(loaded?.killedEnemies).toEqual(['grasslands:14,14', 'forest:30,14']);
  });

  it('returns null on corrupt JSON', () => {
    localStorage.setItem('verdant-chronicles-save-0', 'not-valid-json{{');
    expect(SaveSystem.load()).toBeNull();
  });

  // ── Legacy migration (pre-stats saves stored a 3-slot inventory) ──

  it('migrates a legacy inventory into potion/attack stats', () => {
    const legacy = {
      hp: 4,
      zone: 'forest',
      inventory: ['potion', 'sword_upgrade', 'potion'] as InventoryItem[],
      xp: 25,
      level: 3,
      savedAt: 1000,
    };
    localStorage.setItem('verdant-chronicles-save-0', JSON.stringify(legacy));
    const loaded = SaveSystem.load();
    expect(loaded?.potions).toBe(2);
    expect(loaded?.attackBonus).toBe(2); // one sword upgrade = +2
    expect(loaded?.maxHp).toBe(6);
    expect(loaded?.posX).toBeNull();
    expect(loaded?.projectileDamage).toBe(1);
    expect(loaded?.shieldCharges).toBe(0);
    expect(loaded?.gold).toBe(0);
    expect(loaded?.collectedShards).toEqual([]);
  });

  it('explicit stats win over a leftover legacy inventory', () => {
    localStorage.setItem('verdant-chronicles-save-0', JSON.stringify({
      hp: 4,
      inventory: ['potion'],
      potions: 5,
      attackBonus: 4,
    }));
    const loaded = SaveSystem.load();
    expect(loaded?.potions).toBe(5);
    expect(loaded?.attackBonus).toBe(4);
  });

  it('round-trips the new stat fields', () => {
    SaveSystem.save(FULL_SAVE);
    const loaded = SaveSystem.load();
    expect(loaded?.projectileDamage).toBe(2);
    expect(loaded?.shieldCharges).toBe(1);
    expect(loaded?.posY).toBe(512);
    expect(loaded?.collectedShards).toEqual(['shard_1']);
  });
});

describe('quest turn-in migration (questsV2)', () => {
  beforeEach(() => localStorage.clear());

  it('old saves paid quest rewards on completion: their -1 becomes -2 (no double reward)', () => {
    localStorage.setItem('verdant-chronicles-save-0', JSON.stringify({ level: 3, sideQuests: { elara_herbs: -1, bram_dragons: 1, magnus_table: -2 } }));
    SaveSystem.setSlot(0);
    const loaded = SaveSystem.load();
    expect(loaded?.sideQuests).toEqual({ elara_herbs: -2, bram_dragons: 1, magnus_table: -2 });
    expect(loaded?.questsV2).toBe(true);
  });

  it('new saves keep -1 = ready to hand in', () => {
    localStorage.setItem('verdant-chronicles-save-0', JSON.stringify({ level: 3, questsV2: true, sideQuests: { elara_herbs: -1 } }));
    SaveSystem.setSlot(0);
    expect(SaveSystem.load()?.sideQuests).toEqual({ elara_herbs: -1 });
  });
});

describe('gear in the save', () => {
  beforeEach(() => localStorage.clear());

  it('equipment and bag survive a save/load round trip', () => {
    const sword = { id: 'w1', slot: 'weapon' as const, rarity: 'rare' as const, name: 'Stahlklinge der Eile', tier: 3, stats: { damage: 2, atkSpeed: 8 } };
    const boots = { id: 'b1', slot: 'boots' as const, rarity: 'common' as const, name: 'Lederstiefel', tier: 1, stats: { moveSpeed: 3 } };
    SaveSystem.setSlot(0);
    SaveSystem.save({ ...FULL_SAVE, equipment: { weapon: sword }, bag: [boots] });
    const loaded = SaveSystem.load();
    expect(loaded?.equipment.weapon?.name).toBe('Stahlklinge der Eile');
    expect(loaded?.bag).toHaveLength(1);
  });

  it('broken or misplaced items are dropped, old saves get empty gear', () => {
    localStorage.setItem('verdant-chronicles-save-0', JSON.stringify({
      level: 2,
      equipment: { weapon: { id: 'x', slot: 'boots', rarity: 'common', name: 'x', tier: 1, stats: {} }, helm: { nonsense: true } },
      bag: [{ id: 'y' }, { id: 'z', slot: 'amulet', rarity: 'magic', name: 'Holzamulett', tier: 1, stats: { crit: 2 } }],
    }));
    SaveSystem.setSlot(0);
    const loaded = SaveSystem.load();
    expect(loaded?.equipment).toEqual({});
    expect(loaded?.bag.map(i => i.id)).toEqual(['z']);
    localStorage.setItem('verdant-chronicles-save-0', JSON.stringify({ level: 2 }));
    expect(SaveSystem.load()?.bag).toEqual([]);
  });
});
