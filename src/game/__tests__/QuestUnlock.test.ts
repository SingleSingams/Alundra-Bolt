import { describe, it, expect } from 'vitest';
import { SIDE_QUESTS, isSideQuestUnlocked, sideQuestsUnlockedBy } from '../StoryScript';
import { ZONE_CONFIGS } from '../ZoneConfigs';

const zoneOf: Record<string, string> = {};
for (const [zone, cfg] of Object.entries(ZONE_CONFIGS)) for (const n of cfg.npcs) zoneOf[n.id] ??= zone;
const ids = new Set(SIDE_QUESTS.map(q => q.id));

describe('side quest unlock chains', () => {
  it('only requires quests that exist, never itself', () => {
    for (const q of SIDE_QUESTS) {
      for (const r of q.requires ?? []) {
        expect(ids.has(r), `${q.id} requires unknown ${r}`).toBe(true);
        expect(r).not.toBe(q.id);
      }
    }
  });

  it('every quest becomes available by handing quests in (no cycles)', () => {
    const progress: Record<string, number | undefined> = {};
    let open = SIDE_QUESTS.filter(q => isSideQuestUnlocked(q, progress));
    let guard = 0;
    while (open.length && guard++ < 100) {
      for (const q of open) progress[q.id] = -2;
      open = SIDE_QUESTS.filter(q => progress[q.id] === undefined && isSideQuestUnlocked(q, progress));
    }
    expect(SIDE_QUESTS.filter(q => progress[q.id] !== -2).map(q => q.id)).toEqual([]);
  });

  it('a fresh game offers only a few tasks per area', () => {
    const fresh: Record<string, number | undefined> = {};
    const perZone: Record<string, number> = {};
    for (const q of SIDE_QUESTS) {
      if (isSideQuestUnlocked(q, fresh)) perZone[zoneOf[q.giver]] = (perZone[zoneOf[q.giver]] ?? 0) + 1;
    }
    for (const [zone, n] of Object.entries(perZone)) expect(n, zone).toBeLessThanOrEqual(2);
    // the village (where the game starts) still has something to do
    expect(perZone.grasslands).toBeGreaterThanOrEqual(2);
  });

  it('needs a hand-in, not just the goal reached', () => {
    const bram = SIDE_QUESTS.find(q => q.id === 'bram_dragons')!;
    expect(isSideQuestUnlocked(bram, { hilde_bread: -1 })).toBe(false);
    expect(isSideQuestUnlocked(bram, { hilde_bread: -2 })).toBe(true);
  });

  it('names what a hand-in opens up, and nothing already running', () => {
    const opened = sideQuestsUnlockedBy('hilde_bread', { hilde_bread: -2 }).map(q => q.id);
    expect(opened.sort()).toEqual(['bram_dragons', 'jorin_chickens']);
    expect(sideQuestsUnlockedBy('hilde_bread', { hilde_bread: -2, jorin_chickens: 0 }).map(q => q.id)).toEqual(['bram_dragons']);
  });

  it('a hand-in never floods the list: at most two new tasks', () => {
    for (const q of SIDE_QUESTS) {
      const opens = SIDE_QUESTS.filter(o => o.requires?.includes(q.id));
      expect(opens.length, q.id).toBeLessThanOrEqual(2);
    }
  });

  it('never more than three tasks open per area, in whatever order they are done', () => {
    // roots + one extra per fork bounds what can be open at once
    const byZone: Record<string, typeof SIDE_QUESTS> = {};
    for (const q of SIDE_QUESTS) (byZone[zoneOf[q.giver]] ??= []).push(q);
    for (const [zone, qs] of Object.entries(byZone)) {
      const roots = qs.filter(q => !q.requires?.length).length;
      const forks = qs.reduce((n, q) => n + Math.max(0, qs.filter(o => o.requires?.includes(q.id)).length - 1), 0);
      expect(roots + forks, zone).toBeLessThanOrEqual(3);
    }
  });
});
