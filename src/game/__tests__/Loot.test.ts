import { describe, it, expect } from 'vitest';
import {
  generateItem, gearStats, rollRarity, salvageYield, itemScore, isItem, formatStat,
  ITEM_SLOTS, ASPECTS, GEAR_CAPS, ZONE_TIER, type Item, type Rarity,
} from '../Loot';
import { ZONE_ORDER } from '../constants';

/** deterministic RNG for repeatable tests */
function seeded(seed: number) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

describe('item generation', () => {
  it('every slot and rarity produces a named item with its slot stat', () => {
    const rng = seeded(1);
    for (const slot of ITEM_SLOTS) {
      for (const rarity of ['common', 'magic', 'rare', 'legendary'] as Rarity[]) {
        for (let tier = 1; tier <= 6; tier++) {
          const it = generateItem(tier, rng, { slot, rarity });
          expect(it.slot).toBe(slot);
          expect(it.rarity).toBe(rarity);
          expect(it.name.length).toBeGreaterThan(3);
          expect(Object.keys(it.stats).length).toBeGreaterThan(0);
          expect(isItem(it)).toBe(true);
          if (rarity === 'legendary') {
            expect(it.aspect, `${slot} legendary`).toBeDefined();
            expect(ASPECTS[it.aspect!].slots).toContain(slot);
          } else {
            expect(it.aspect).toBeUndefined();
          }
        }
      }
    }
  });

  it('better rarities carry more stats', () => {
    const rng = seeded(7);
    const count = (r: Rarity) => Object.keys(generateItem(3, rng, { slot: 'chest', rarity: r }).stats).length;
    expect(count('rare')).toBeGreaterThanOrEqual(count('common'));
  });

  it('deeper zones give stronger items on average', () => {
    const rng = seeded(3);
    const avg = (tier: number) => {
      let s = 0;
      for (let i = 0; i < 200; i++) s += itemScore(generateItem(tier, rng, { slot: 'weapon', rarity: 'magic' }));
      return s / 200;
    };
    expect(avg(5)).toBeGreaterThan(avg(1));
  });

  it('every zone has a tier, increasing along the road east', () => {
    for (const z of ZONE_ORDER) expect(ZONE_TIER[z]).toBeGreaterThanOrEqual(1);
    expect(ZONE_TIER.boss_room).toBeGreaterThan(ZONE_TIER.forest);
  });

  it('rarity rolls respect the minimum and favour common items early', () => {
    const rng = seeded(11);
    const tally: Record<string, number> = { common: 0, magic: 0, rare: 0, legendary: 0 };
    for (let i = 0; i < 2000; i++) tally[rollRarity(1, rng)]++;
    expect(tally.common).toBeGreaterThan(tally.legendary * 5);
    for (let i = 0; i < 200; i++) expect(rollRarity(1, rng, 'rare')).toMatch(/rare|legendary/);
  });
});

describe('gear stats', () => {
  it('sums equipped items and caps totals', () => {
    const big = (slot: Item['slot']): Item => ({ id: slot, slot, rarity: 'rare', name: 'x', tier: 6, stats: { armor: 99, damage: 99 } });
    const g = gearStats({ weapon: big('weapon'), chest: big('chest') });
    expect(g.stats.armor).toBe(GEAR_CAPS.armor);
    expect(g.stats.damage).toBe(GEAR_CAPS.damage);
    expect(gearStats({}).stats.crit).toBe(0);
  });

  it('collects legendary aspects', () => {
    const it: Item = { id: 'a', slot: 'weapon', rarity: 'legendary', name: 'x', tier: 1, stats: { damage: 1 }, aspect: 'shockwave' };
    expect(gearStats({ weapon: it }).aspects.has('shockwave')).toBe(true);
  });

  it('armor can never make Kael invulnerable', () => {
    expect(GEAR_CAPS.armor).toBeLessThanOrEqual(60);
  });
});

describe('salvage & display', () => {
  it('salvaging always yields materials, more for better items', () => {
    const it = (rarity: Rarity): Item => ({ id: rarity, slot: 'helm', rarity, name: 'x', tier: 1, stats: { armor: 1 } });
    const total = (r: Rarity) => Object.values(salvageYield(it(r))).reduce((a, b) => a + (b ?? 0), 0);
    expect(total('common')).toBeGreaterThan(0);
    expect(total('legendary')).toBeGreaterThan(total('common'));
  });

  it('formats stats in German', () => {
    expect(formatStat('armor', 7)).toBe('+7 % Rüstung');
    expect(formatStat('damage', 2)).toBe('+2 Schaden');
  });

  it('rejects malformed save entries', () => {
    expect(isItem({ id: 'x', slot: 'hat' })).toBe(false);
    expect(isItem(null)).toBe(false);
  });
});
