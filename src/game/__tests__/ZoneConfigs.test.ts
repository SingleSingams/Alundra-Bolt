import { describe, it, expect } from 'vitest';
import { ZONE_CONFIGS, ZoneConfig } from '../ZoneConfigs';
import { ZONE_ORDER, ZoneId, TILE_SIZE, MAP_WIDTH, MAP_HEIGHT } from '../constants';

const inBounds = (tx: number, ty: number) =>
  tx >= 0 && tx < MAP_WIDTH && ty >= 0 && ty < MAP_HEIGHT;

describe('ZONE_CONFIGS', () => {
  it('has an entry for every zone in ZONE_ORDER', () => {
    for (const id of ZONE_ORDER) {
      expect(ZONE_CONFIGS).toHaveProperty(id);
    }
  });

  it('every zone has non-negative numTrees and obstacleDensity in [0,1]', () => {
    for (const [, cfg] of Object.entries(ZONE_CONFIGS) as [string, ZoneConfig][]) {
      expect(cfg.numTrees).toBeGreaterThanOrEqual(0);
      expect(cfg.obstacleDensity).toBeGreaterThanOrEqual(0);
      expect(cfg.obstacleDensity).toBeLessThanOrEqual(1);
    }
  });

  it('every enemy spawn tile coordinate is within map bounds', () => {
    for (const [zone, cfg] of Object.entries(ZONE_CONFIGS) as [string, ZoneConfig][]) {
      for (const spawn of cfg.enemySpawns) {
        if (!inBounds(spawn.tx, spawn.ty)) {
          throw new Error(`${zone} enemy spawn (${spawn.tx},${spawn.ty}) out of bounds`);
        }
      }
    }
  });

  it('every heart spawn tile coordinate is within map bounds', () => {
    for (const [zone, cfg] of Object.entries(ZONE_CONFIGS) as [string, ZoneConfig][]) {
      for (const spawn of cfg.heartSpawns) {
        if (!inBounds(spawn.tx, spawn.ty)) {
          throw new Error(`${zone} heart spawn (${spawn.tx},${spawn.ty}) out of bounds`);
        }
      }
    }
  });

  it('every hazard spawn tile coordinate is within map bounds', () => {
    for (const [zone, cfg] of Object.entries(ZONE_CONFIGS) as [string, ZoneConfig][]) {
      for (const spawn of cfg.hazardSpawns ?? []) {
        if (!inBounds(spawn.tx, spawn.ty)) {
          throw new Error(`${zone} hazard (${spawn.tx},${spawn.ty}) out of bounds`);
        }
        expect(['thorns', 'lava']).toContain(spawn.kind);
      }
    }
  });

  it('all NPC definitions have id, name, and at least one dialog line', () => {
    for (const [, cfg] of Object.entries(ZONE_CONFIGS) as [string, ZoneConfig][]) {
      for (const npc of cfg.npcs) {
        expect(typeof npc.id).toBe('string');
        expect(npc.name.length).toBeGreaterThan(0);
        expect(npc.lines.length).toBeGreaterThan(0);
      }
    }
  });

  it('zone transitions only reference valid zone IDs', () => {
    const validIds = new Set<ZoneId>(ZONE_ORDER);
    for (const [, cfg] of Object.entries(ZONE_CONFIGS) as [string, ZoneConfig][]) {
      for (const target of Object.values(cfg.transitions)) {
        expect(validIds.has(target!)).toBe(true);
      }
    }
  });

  it('boss_room has exactly one bossSpawn within map bounds', () => {
    const boss = ZONE_CONFIGS.boss_room;
    expect(boss.bossSpawn).toBeDefined();
    expect(inBounds(boss.bossSpawn!.tx, boss.bossSpawn!.ty)).toBe(true);
  });

  it('only boss_room has a bossSpawn', () => {
    for (const [id, cfg] of Object.entries(ZONE_CONFIGS) as [string, ZoneConfig][]) {
      if (id !== 'boss_room') {
        expect(cfg.bossSpawn).toBeUndefined();
      }
    }
  });

  it('TILE_SIZE is positive', () => {
    expect(TILE_SIZE).toBeGreaterThan(0);
  });
});

// ─── WP9: Orientierung & Weltzuverlässigkeit ─────────────────────────────────

import { ZONE_CONFIGS as WP9_CONFIGS } from '../ZoneConfigs';
import { isInCorridor, CORRIDOR_HALF_TILES, MAP_HEIGHT as WP9_MAP_H, MAP_WIDTH as WP9_MAP_W } from '../constants';

describe('zone graph connectivity', () => {
  it('the boss room is reachable from the grasslands via transitions', () => {
    const visited = new Set<string>();
    const queue: string[] = ['grasslands'];
    while (queue.length) {
      const z = queue.shift()!;
      if (visited.has(z)) continue;
      visited.add(z);
      const t = WP9_CONFIGS[z as keyof typeof WP9_CONFIGS].transitions;
      for (const target of Object.values(t)) if (target) queue.push(target);
    }
    expect(visited.has('boss_room')).toBe(true);
  });

  it('every non-start zone has a way back west', () => {
    for (const [id, cfg] of Object.entries(WP9_CONFIGS)) {
      if (id === 'grasslands' || id === 'lakeside') continue;
      expect(cfg.transitions.west, `${id} needs a west exit`).toBeDefined();
    }
  });

  it('the Silberufer side area hangs off the village and leads back east', () => {
    expect(WP9_CONFIGS.grasslands.transitions.west).toBe('lakeside');
    expect(WP9_CONFIGS.lakeside.transitions.east).toBe('grasslands');
    expect(WP9_CONFIGS.lakeside.transitions.west).toBeUndefined();
  });
});

describe('guaranteed walkable corridor', () => {
  it('the corridor band covers the centre line', () => {
    expect(isInCorridor(Math.floor(WP9_MAP_H / 2))).toBe(true);
    expect(isInCorridor(Math.floor(WP9_MAP_H / 2) + CORRIDOR_HALF_TILES)).toBe(true);
    expect(isInCorridor(0)).toBe(false);
  });

  it('no secret wall sits inside the cleared corridor (it would be auto-bypassed)', () => {
    for (const cfg of Object.values(WP9_CONFIGS)) {
      if (!cfg.secretWall) continue;
      expect(isInCorridor(cfg.secretWall.ty)).toBe(false);
    }
  });

  it('secret walls are inside the map bounds', () => {
    for (const cfg of Object.values(WP9_CONFIGS)) {
      if (!cfg.secretWall) continue;
      expect(cfg.secretWall.tx).toBeGreaterThan(0);
      expect(cfg.secretWall.tx).toBeLessThan(WP9_MAP_W);
    }
  });
});

describe('Selins Hinweis (G2)', () => {
  it('points to the side of the map the shield wall is actually on', () => {
    const wall = WP9_CONFIGS.dungeon.secretWall!;
    const selin = WP9_CONFIGS.dungeon.npcs.find(n => n.id === 'selin')!;
    const hint = selin.lines.join(' ');
    const wallIsWest = wall.tx < WP9_MAP_W / 2;
    if (wallIsWest) {
      expect(hint.toUpperCase()).toContain('WEST');
      expect(hint.toUpperCase()).not.toContain('OSTFLÜGEL');
    } else {
      expect(hint.toUpperCase()).toContain('OST');
    }
  });

  it('explains HOW to open the wall (hit it with the sword)', () => {
    const selin = WP9_CONFIGS.dungeon.npcs.find(n => n.id === 'selin')!;
    expect(selin.lines.join(' ')).toMatch(/Schwert/);
  });
});

// ─── WP10: Inhalt (Dichte, Shards) ───────────────────────────────────────────

describe('song shards (Liedfragmente)', () => {
  const allShards = Object.values(WP9_CONFIGS).flatMap(c => c.shards ?? []);

  it('there are exactly 6 shards in the world', () => {
    expect(allShards.length).toBe(6);
  });

  it('shard ids are unique and follow the shard_N scheme', () => {
    const ids = allShards.map(s => s.id);
    expect(new Set(ids).size).toBe(6);
    for (const id of ids) expect(id).toMatch(/^shard_[1-6]$/);
  });

  it('all shards are inside the map bounds', () => {
    for (const sh of allShards) {
      expect(sh.tx).toBeGreaterThan(0);
      expect(sh.tx).toBeLessThan(WP9_MAP_W);
      expect(sh.ty).toBeGreaterThan(0);
      expect(sh.ty).toBeLessThan(WP9_MAP_H);
    }
  });
});

describe('enemy density (WP10)', () => {
  it('combat zones carry a healthy enemy count', () => {
    expect(WP9_CONFIGS.forest.enemySpawns.length).toBeGreaterThanOrEqual(12);
    expect(WP9_CONFIGS.dungeon.enemySpawns.length).toBeGreaterThanOrEqual(14);
    expect(WP9_CONFIGS.dungeon_interior.enemySpawns.length).toBeGreaterThanOrEqual(16);
  });

  it('the village stays peaceful', () => {
    expect(WP9_CONFIGS.grasslands.enemySpawns.length).toBe(0);
  });

  it('no enemy spawns inside the spawn-safe centre', () => {
    for (const cfg of Object.values(WP9_CONFIGS)) {
      for (const sp of cfg.enemySpawns) {
        const c = Math.floor(WP9_MAP_W / 2);
        const d = Math.max(Math.abs(sp.tx - c), Math.abs(sp.ty - c));
        expect(d).toBeGreaterThanOrEqual(3);
      }
    }
  });
});
