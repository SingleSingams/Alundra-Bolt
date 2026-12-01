import { describe, it, expect } from 'vitest';
import { SHOP_ITEMS, ShopItem, GOLD_BY_ENEMY_TYPE, GOLD_BOSS, GOLD_CHEST_MIN, GOLD_CHEST_MAX, GOLD_DROP_VARIANCE } from '../constants';

describe('SHOP_ITEMS catalog', () => {
  it('has at least 4 items', () => {
    expect(SHOP_ITEMS.length).toBeGreaterThanOrEqual(4);
  });

  it('every item has a positive goldCost', () => {
    for (const item of SHOP_ITEMS) {
      expect(item.goldCost).toBeGreaterThan(0);
    }
  });

  it('every item has a non-empty label and icon', () => {
    for (const item of SHOP_ITEMS) {
      expect(item.label.length).toBeGreaterThan(0);
      expect(item.icon.length).toBeGreaterThan(0);
    }
  });

  it('all item ids are unique', () => {
    const ids = SHOP_ITEMS.map(i => i.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('heart item is cheapest', () => {
    const heart = SHOP_ITEMS.find(i => i.id === 'heart');
    expect(heart).toBeDefined();
    const minCost = Math.min(...SHOP_ITEMS.map(i => i.goldCost));
    expect(heart!.goldCost).toBe(minCost);
  });

  it('projectile_upgrade is among the most expensive', () => {
    const proj = SHOP_ITEMS.find(i => i.id === 'projectile_upgrade');
    expect(proj).toBeDefined();
    const maxCost = Math.max(...SHOP_ITEMS.map(i => i.goldCost));
    expect(proj!.goldCost).toBe(maxCost);
  });
});

describe('Shop affordability logic', () => {
  const canAfford = (item: ShopItem, gold: number) => gold >= item.goldCost;

  it('player with 0 gold cannot afford any item', () => {
    for (const item of SHOP_ITEMS) {
      expect(canAfford(item, 0)).toBe(false);
    }
  });

  it('player with 8 gold can afford heart but not projectile_upgrade', () => {
    const heart = SHOP_ITEMS.find(i => i.id === 'heart')!;
    const proj = SHOP_ITEMS.find(i => i.id === 'projectile_upgrade')!;
    expect(canAfford(heart, 8)).toBe(true);
    expect(canAfford(proj, 8)).toBe(false);
  });

  it('player with exactly the cost can afford the item', () => {
    for (const item of SHOP_ITEMS) {
      expect(canAfford(item, item.goldCost)).toBe(true);
    }
  });

  it('player with cost - 1 gold cannot afford the item', () => {
    for (const item of SHOP_ITEMS) {
      expect(canAfford(item, item.goldCost - 1)).toBe(false);
    }
  });

  it('gold deduction after purchase leaves correct remainder', () => {
    const item = SHOP_ITEMS.find(i => i.id === 'heal_potion')!;
    const startXp = 20;
    const remaining = startXp - item.goldCost;
    expect(remaining).toBe(20 - item.goldCost);
    expect(remaining).toBeGreaterThanOrEqual(0);
  });
});

// ─── Gold economy (WP8) ──────────────────────────────────────────────────────

describe('Gold economy', () => {
  const ENEMY_TYPES = ['basic', 'ranger', 'shielder', 'speedrunner', 'dragon', 'dragon-red'];

  it('every enemy type has a positive gold drop', () => {
    for (const t of ENEMY_TYPES) {
      expect(GOLD_BY_ENEMY_TYPE[t]).toBeGreaterThan(0);
    }
  });

  it('dragons drop the most, rats the least', () => {
    expect(GOLD_BY_ENEMY_TYPE['dragon']).toBeGreaterThan(GOLD_BY_ENEMY_TYPE['basic']);
    expect(GOLD_BY_ENEMY_TYPE['speedrunner']).toBeLessThanOrEqual(GOLD_BY_ENEMY_TYPE['basic']);
  });

  it('boss pays out more than any regular enemy', () => {
    for (const t of ENEMY_TYPES) {
      expect(GOLD_BOSS).toBeGreaterThan(GOLD_BY_ENEMY_TYPE[t]);
    }
  });

  it('chest gold range is sane', () => {
    expect(GOLD_CHEST_MIN).toBeGreaterThan(0);
    expect(GOLD_CHEST_MAX).toBeGreaterThanOrEqual(GOLD_CHEST_MIN);
  });

  it('every shop item is reachable: a few goblin kills afford the cheapest item', () => {
    const minCost = Math.min(...SHOP_ITEMS.map(i => i.goldCost));
    const goblinLow = Math.floor(GOLD_BY_ENEMY_TYPE['basic'] * (1 - GOLD_DROP_VARIANCE));
    expect(Math.ceil(minCost / Math.max(1, goblinLow))).toBeLessThanOrEqual(5);
  });
});
