import { describe, it, expect } from 'vitest';
import {
  generateItem, gearStats, rollRarity, salvageYield, itemScore, isItem, formatStat,
  upgradeItem, rerollItem, forgeCost, displayName, FORGE_MAX_TIER, statChanges, implicitStats,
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

describe('Torvin\'s forge', () => {
  const sword = (rarity: Rarity, tier = 2, extra: Partial<Item['stats']> = {}): Item => ({
    id: 'f', slot: 'weapon', rarity, name: 'x', tier, stats: { damage: 2, ...extra },
  });

  it('refining lifts the tier and every stat, and counts the forging', () => {
    const before = sword('rare', 2, { crit: 4, fury: 10 });
    const after = upgradeItem(before);
    expect(after.tier).toBe(3);
    expect(after.forged).toBe(1);
    for (const k of Object.keys(before.stats) as Array<keyof Item['stats']>) {
      expect(after.stats[k]!).toBeGreaterThan(before.stats[k]!);
    }
    expect(displayName(upgradeItem(after))).toMatch(/\+2$/);
  });

  it('refining stops at the top tier and costs nothing there', () => {
    const top = sword('magic', FORGE_MAX_TIER);
    expect(upgradeItem(top)).toBe(top);
    expect(forgeCost(top, 'upgrade')).toBeNull();
  });

  it('re-rolling keeps the slot stat and rerolls the extras', () => {
    let x = 0.2;
    const rng = () => (x = (x * 7.31 + 0.137) % 1);
    const before = sword('rare', 3, { crit: 1, fury: 1 });
    const after = rerollItem(before, rng);
    expect(after.stats.damage).toBe(before.stats.damage);
    const extras = Object.keys(after.stats).filter(k => k !== 'damage');
    expect(extras.length).toBeGreaterThanOrEqual(1);
    expect(after.tier).toBe(before.tier);
    // commons have nothing to re-roll
    expect(forgeCost(sword('common'), 'reroll')).toBeNull();
  });

  it('the forge preview lists every changed stat (before → after)', () => {
    const before = sword('rare', 2, { crit: 4, fury: 10 });
    const changes = statChanges(before, upgradeItem(before));
    expect(changes.map(c => c.stat).sort()).toEqual(['crit', 'damage', 'fury']);
    for (const c of changes) expect(c.to).toBeGreaterThan(c.from);
    // a stat that disappears or appears shows up too (re-roll)
    const swapped: Item = { ...before, stats: { damage: 2, atkSpeed: 6 } };
    const diff = statChanges(before, swapped);
    expect(diff).toContainEqual({ stat: 'crit', from: 4, to: 0 });
    expect(diff).toContainEqual({ stat: 'atkSpeed', from: 0, to: 6 });
    expect(diff.some(c => c.stat === 'damage')).toBe(false);
    // a weapon keeps its damage when re-rolled
    expect(implicitStats('weapon')).toContain('damage');
  });

  it('better and deeper gear costs more to work', () => {
    const c = (r: Rarity, t: number) => forgeCost(sword(r, t), 'upgrade')!.gold;
    expect(c('magic', 2)).toBeGreaterThan(c('common', 2));
    expect(c('legendary', 2)).toBeGreaterThan(c('rare', 2));
    expect(c('rare', 4)).toBeGreaterThan(c('rare', 2));
    expect(forgeCost(sword('legendary', 3), 'upgrade')!.mats.essence).toBeGreaterThan(0);
  });

  it('every aspect has a description and fits two slots', () => {
    for (const a of Object.values(ASPECTS)) {
      expect(a.desc.length).toBeGreaterThan(10);
      expect(a.slots.length).toBe(2);
    }
    expect(Object.keys(ASPECTS).length).toBeGreaterThanOrEqual(11);
  });
});
