import { describe, it, expect } from 'vitest';
import {
  getStoryStage,
  INTRO_LINES,
  ZONE_ENTRY_BEATS,
  SHIELD_REVELATION,
  STORY_NPC_LINES,
  BOSS_INTRO,
  BOSS_PHASE3_LINE,
  ARTHOS_FAREWELL,
  EPILOGUE,
  EPILOGUE_TITLE,
  GAME_OVER_FLAVOR,
  StoryStage,
} from '../StoryScript';
import { ZONE_CONFIGS } from '../ZoneConfigs';

const VALID_STAGES: StoryStage[] = ['act1', 'act2', 'act3', 'done'];

describe('getStoryStage', () => {
  it('follows the act progression', () => {
    expect(getStoryStage(0, false, false)).toBe('act1');
    expect(getStoryStage(4, false, false)).toBe('act1');
    expect(getStoryStage(5, false, false)).toBe('act2');
    expect(getStoryStage(5, true, false)).toBe('act3');
    expect(getStoryStage(5, true, true)).toBe('done');
  });

  it('shield found implies act3 even mid-kills (out-of-order play)', () => {
    expect(getStoryStage(2, true, false)).toBe('act3');
  });
});

describe('story beats', () => {
  const allBeats = [
    ...Object.values(ZONE_ENTRY_BEATS),
    SHIELD_REVELATION,
    BOSS_INTRO,
    ARTHOS_FAREWELL,
  ];

  it('every beat has a unique id, a speaker and lines', () => {
    const ids = allBeats.map(b => b.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const beat of allBeats) {
      expect(beat.npcName.length).toBeGreaterThan(0);
      expect(beat.lines.length).toBeGreaterThan(0);
      for (const line of beat.lines) expect(line.trim().length).toBeGreaterThan(0);
    }
  });

  it('zone entry beats only reference real zones', () => {
    for (const zone of Object.keys(ZONE_ENTRY_BEATS)) {
      expect(ZONE_CONFIGS).toHaveProperty(zone);
    }
  });

  it('boss room has no separate zone-entry beat (BOSS_INTRO covers it)', () => {
    expect(ZONE_ENTRY_BEATS).not.toHaveProperty('boss_room');
  });
});

describe('STORY_NPC_LINES', () => {
  it('every npc id exists in some zone config', () => {
    const npcIds = new Set(
      Object.values(ZONE_CONFIGS).flatMap(cfg => cfg.npcs.map(n => n.id)),
    );
    for (const npcId of Object.keys(STORY_NPC_LINES)) {
      expect(npcIds.has(npcId)).toBe(true);
    }
  });

  it('only uses valid stages and non-empty lines', () => {
    for (const stages of Object.values(STORY_NPC_LINES)) {
      for (const [stage, lines] of Object.entries(stages)) {
        expect(VALID_STAGES).toContain(stage as StoryStage);
        expect(lines!.length).toBeGreaterThan(0);
      }
    }
  });

  it('mira carries the full arc (act2, act3 confession, done)', () => {
    expect(STORY_NPC_LINES.mira?.act2).toBeDefined();
    expect(STORY_NPC_LINES.mira?.act3).toBeDefined();
    expect(STORY_NPC_LINES.mira?.done).toBeDefined();
    // the confession names her brother
    expect(STORY_NPC_LINES.mira!.act3!.join(' ')).toContain('Arthos');
  });
});

describe('narrative coherence', () => {
  it('the shield revelation names Arthos before the boss recognizes it', () => {
    expect(SHIELD_REVELATION.lines.join(' ')).toContain('Arthos');
    expect(BOSS_INTRO.lines.join(' ')).toContain('Schild');
  });

  it('the farewell resolves the song motif planted in the forest', () => {
    expect(ARTHOS_FAREWELL.lines.join(' ')).toContain('Lied');
    expect(BOSS_PHASE3_LINE).toContain('Lied');
  });

  it('intro and epilogue are present and substantial', () => {
    expect(INTRO_LINES.length).toBeGreaterThanOrEqual(4);
    expect(EPILOGUE.length).toBeGreaterThanOrEqual(3);
    expect(EPILOGUE_TITLE.length).toBeGreaterThan(0);
    expect(GAME_OVER_FLAVOR.length).toBeGreaterThan(0);
  });
});

// ─── WP11: Story-Ausbau ──────────────────────────────────────────────────────

import {
  ARTHOS_TRACES,
  SHARD_MEMORIES,
  ALL_SHARDS_BEAT,
  EPILOGUE_SHARD_BONUS,
  STORY_NPC_LINES as WP11_NPC_LINES,
} from '../StoryScript';
import { ZONE_CONFIGS as WP11_CONFIGS } from '../ZoneConfigs';
import { MAP_WIDTH as WP11_W, MAP_HEIGHT as WP11_H, TOTAL_SONG_SHARDS } from '../constants';

describe('Arthos traces (proximity beats)', () => {
  it('there are 3-5 traces with unique ids', () => {
    expect(ARTHOS_TRACES.length).toBeGreaterThanOrEqual(3);
    expect(ARTHOS_TRACES.length).toBeLessThanOrEqual(5);
    expect(new Set(ARTHOS_TRACES.map(t => t.id)).size).toBe(ARTHOS_TRACES.length);
  });

  it('every trace sits in a valid zone and inside the map', () => {
    for (const t of ARTHOS_TRACES) {
      expect(WP11_CONFIGS[t.zone]).toBeDefined();
      expect(t.tx).toBeGreaterThan(0);
      expect(t.tx).toBeLessThan(WP11_W);
      expect(t.ty).toBeGreaterThan(0);
      expect(t.ty).toBeLessThan(WP11_H);
      expect(t.radiusTiles).toBeGreaterThan(0);
      expect(t.lines.length).toBeGreaterThan(0);
    }
  });

  it('trace ids do not collide with other story beat ids', () => {
    const beatIds = new Set(['enter_forest', 'enter_dungeon', 'enter_interior', 'shield_revelation', 'boss_intro', 'arthos_farewell', ALL_SHARDS_BEAT.id]);
    for (const t of ARTHOS_TRACES) expect(beatIds.has(t.id)).toBe(false);
  });

  it('the Mira checkpoint beat exists in the dungeon interior', () => {
    const mira = ARTHOS_TRACES.find(t => t.id === 'mira_checkpoint');
    expect(mira).toBeDefined();
    expect(mira!.zone).toBe('dungeon_interior');
  });
});

describe('shard memories (SHARD_MEMORIES)', () => {
  it('every shard in the world has a memory text', () => {
    const shardIds = Object.values(WP11_CONFIGS).flatMap(c => c.shards ?? []).map(s => s.id);
    expect(shardIds.length).toBe(TOTAL_SONG_SHARDS);
    for (const id of shardIds) {
      expect(SHARD_MEMORIES[id], `memory for ${id}`).toBeDefined();
      expect(SHARD_MEMORIES[id].lines.length).toBeGreaterThan(0);
    }
  });

  it('the all-shards beat and bonus epilogue exist', () => {
    expect(ALL_SHARDS_BEAT.lines.length).toBeGreaterThan(0);
    expect(EPILOGUE_SHARD_BONUS.length).toBeGreaterThan(20);
  });
});

describe('done-stage NPC lines (WP11)', () => {
  it('mira, guard, magnus and lina all have done-stage dialog', () => {
    for (const id of ['mira', 'guard', 'magnus', 'lina']) {
      expect(WP11_NPC_LINES[id]?.done?.length ?? 0, `${id} done lines`).toBeGreaterThan(0);
    }
  });
});

describe('intro, quest steps and barks', () => {
  it('the illustrated intro has 4 panels with image, title and text', async () => {
    const { INTRO_PANELS } = await import('../StoryScript');
    expect(INTRO_PANELS).toHaveLength(4);
    for (const p of INTRO_PANELS) {
      expect(p.image).toMatch(/^assets\/story\/.+\.webp$/);
      expect(p.title.length).toBeGreaterThan(0);
      expect(p.text.length).toBeGreaterThan(20);
    }
  });

  it('every main quest step says what, where and why', async () => {
    const { MAIN_QUEST_STEPS } = await import('../StoryScript');
    for (const step of Object.values(MAIN_QUEST_STEPS)) {
      expect(step.act).toMatch(/^Akt /);
      expect(step.label.length).toBeGreaterThan(5);
      expect(step.hint.length).toBeGreaterThan(30);
    }
  });

  it('barks only exist for real NPCs and are short enough for a bubble', async () => {
    const { NPC_BARKS } = await import('../StoryScript');
    const { ZONE_CONFIGS } = await import('../ZoneConfigs');
    const ids = new Set(Object.values(ZONE_CONFIGS).flatMap(c => c.npcs.map(n => n.id)));
    for (const [id, lines] of Object.entries(NPC_BARKS)) {
      expect(ids.has(id), `bark for unknown NPC ${id}`).toBe(true);
      expect(lines.length).toBeGreaterThan(0);
      for (const l of lines) expect(l.length, l).toBeLessThanOrEqual(70);
    }
  });
});

describe('village quests (Schritt 1)', () => {
  it('fetch quests point at a real zone, inside the map', async () => {
    const { SIDE_QUESTS } = await import('../StoryScript');
    const { ZONE_CONFIGS } = await import('../ZoneConfigs');
    const { MAP_WIDTH, MAP_HEIGHT, isInCorridor } = await import('../constants');
    const fetches = SIDE_QUESTS.filter(q => q.kind === 'fetch');
    expect(fetches.length).toBeGreaterThanOrEqual(2);
    for (const q of fetches) {
      expect(q.fetch, q.id).toBeDefined();
      expect(ZONE_CONFIGS[q.fetch!.zone]).toBeDefined();
      expect(q.fetch!.spots.length, q.id).toBe(q.goal);
      for (const sp of q.fetch!.spots) {
        expect(sp.tx).toBeGreaterThan(2);
        expect(sp.tx).toBeLessThan(MAP_WIDTH - 2);
        expect(sp.ty).toBeGreaterThan(2);
        expect(sp.ty).toBeLessThan(MAP_HEIGHT - 2);
        // off the main road, so finding it is a little detour
        expect(isInCorridor(sp.ty), `${q.id} ${sp.tx},${sp.ty}`).toBe(false);
      }
    }
  });

  it('shard and hen quests are achievable', async () => {
    const { SIDE_QUESTS } = await import('../StoryScript');
    const { TOTAL_SONG_SHARDS } = await import('../constants');
    for (const q of SIDE_QUESTS.filter(x => x.kind === 'collect_shards')) expect(q.goal).toBeLessThanOrEqual(TOTAL_SONG_SHARDS);
    for (const q of SIDE_QUESTS.filter(x => x.kind === 'catch')) {
      expect(q.catch, q.id).toBeDefined();
      expect(q.catch!.spots.length, q.id).toBe(q.goal);
    }
    for (const q of SIDE_QUESTS.filter(x => x.kind === 'kill_guardian')) expect(q.guardian, q.id).toBeDefined();
  });

  it('every new villager has a quest or something to say', async () => {
    const { SIDE_QUESTS, NPC_BARKS } = await import('../StoryScript');
    for (const id of ['hilde', 'jorin', 'tim', 'ella', 'liras', 'ole', 'agnes', 'brann']) {
      expect(NPC_BARKS[id]?.length, id).toBeGreaterThan(0);
    }
    const givers = new Set(SIDE_QUESTS.map(q => q.giver));
    for (const id of ['hilde', 'jorin', 'ella', 'liras', 'ole']) expect(givers.has(id), id).toBe(true);
  });
});

describe('forest quests (Schritt 2)', () => {
  it('every forest newcomer has a quest, a sprite and barks', async () => {
    const { SIDE_QUESTS, NPC_BARKS } = await import('../StoryScript');
    const { ZONE_CONFIGS } = await import('../ZoneConfigs');
    const { NPC_SPRITE_KEYS } = await import('../constants');
    const forestNpcs = ZONE_CONFIGS.forest.npcs;
    for (const id of ['rowan', 'morla', 'pim', 'jasper']) {
      const npc = forestNpcs.find(n => n.id === id);
      expect(npc, id).toBeDefined();
      expect((NPC_SPRITE_KEYS as readonly string[]).includes(npc!.spriteKey!), id).toBe(true);
      expect(NPC_BARKS[id]?.length, id).toBeGreaterThan(0);
    }
    const givers = new Set(SIDE_QUESTS.map(q => q.giver));
    for (const id of ['rowan', 'morla', 'pim', 'brann', 'lina', 'theron']) expect(givers.has(id), id).toBe(true);
  });

  it('one quest per giver', async () => {
    const { SIDE_QUESTS } = await import('../StoryScript');
    const givers = SIDE_QUESTS.map(q => q.giver);
    expect(new Set(givers).size).toBe(givers.length);
  });

  it('the forest has enough wolves, and the guardian waits in a clearing', async () => {
    const { SIDE_QUESTS } = await import('../StoryScript');
    const { ZONE_CONFIGS } = await import('../ZoneConfigs');
    const forest = ZONE_CONFIGS.forest;
    const wolves = forest.enemySpawns.filter(e => e.type === 'wolf').length;
    for (const q of SIDE_QUESTS.filter(x => x.kind === 'kill_wolf')) expect(wolves).toBeGreaterThanOrEqual(q.goal);
    for (const q of SIDE_QUESTS.filter(x => x.kind === 'kill_guardian')) {
      const g = q.guardian!;
      const inClearing = (ZONE_CONFIGS[g.zone].clearings ?? []).some(c => Math.max(Math.abs(c.tx - g.tx), Math.abs(c.ty - g.ty)) <= c.r - 1);
      expect(inClearing, q.id).toBe(true);
    }
  });

  it('quest spots do not sit on top of each other or on NPCs', async () => {
    const { SIDE_QUESTS } = await import('../StoryScript');
    const { ZONE_CONFIGS } = await import('../ZoneConfigs');
    const { TILE_SIZE } = await import('../constants');
    const seen = new Map<string, string>();
    for (const q of SIDE_QUESTS) {
      for (const sp of q.fetch?.spots ?? []) {
        const k = `${q.fetch!.zone}:${sp.tx},${sp.ty}`;
        expect(seen.get(k), `${q.id} collides with ${seen.get(k)}`).toBeUndefined();
        seen.set(k, q.id);
        for (const npc of ZONE_CONFIGS[q.fetch!.zone].npcs) {
          const d = Math.hypot(npc.x - (sp.tx + 0.5) * TILE_SIZE, npc.y - (sp.ty + 0.5) * TILE_SIZE);
          expect(d, `${q.id} near ${npc.id}`).toBeGreaterThan(64);
        }
      }
    }
  });
});

describe('Silberufer (Schritt 3)', () => {
  it('every lakeside resident has a quest, a sprite and barks', async () => {
    const { SIDE_QUESTS, NPC_BARKS, ZONE_ENTRY_BEATS } = await import('../StoryScript');
    const { ZONE_CONFIGS } = await import('../ZoneConfigs');
    for (const id of ['gerold', 'wenna', 'nele', 'brida']) {
      expect(ZONE_CONFIGS.lakeside.npcs.some(n => n.id === id), id).toBe(true);
      expect(NPC_BARKS[id]?.length, id).toBeGreaterThan(0);
      expect(SIDE_QUESTS.some(q => q.giver === id), id).toBe(true);
    }
    expect(SIDE_QUESTS.find(q => q.id === 'agnes_tea')?.targetNpc).toBe('brida');
    expect(ZONE_ENTRY_BEATS.lakeside?.lines.length).toBeGreaterThan(0);
  });

  it('enough crabs for Gerold, and Brida\'s mementos each have their own picture', async () => {
    const { SIDE_QUESTS } = await import('../StoryScript');
    const { ZONE_CONFIGS } = await import('../ZoneConfigs');
    const crabs = ZONE_CONFIGS.lakeside.enemySpawns.filter(e => e.type === 'crab').length;
    for (const q of SIDE_QUESTS.filter(x => x.kind === 'kill_crab')) expect(crabs).toBeGreaterThanOrEqual(q.goal);
    const brida = SIDE_QUESTS.find(q => q.id === 'brida_memories')!;
    const textures = brida.fetch!.spots.map(sp => sp.texture);
    expect(new Set(textures).size).toBe(3);
    expect(brida.rewardItem).toBe('hp_up');
  });

  it('nothing quest-related lies in the lake', async () => {
    const { SIDE_QUESTS } = await import('../StoryScript');
    const { ZONE_CONFIGS } = await import('../ZoneConfigs');
    const { TILE_SIZE, WORLD_WIDTH, WORLD_HEIGHT } = await import('../constants');
    // keep in sync with LAKE.water in WorldDressing
    const water = { cx: 420, cy: 390, rx: 248, ry: 114 };
    const inLake = (x: number, y: number) => ((x - water.cx) / (water.rx + 24)) ** 2 + ((y - water.cy) / (water.ry + 24)) ** 2 < 1;
    const cx = WORLD_WIDTH / 2, cy = WORLD_HEIGHT / 2;
    const pts: Array<[string, number, number]> = [];
    for (const q of SIDE_QUESTS) {
      if (q.fetch?.zone === 'lakeside') for (const sp of q.fetch.spots) pts.push([q.id, (sp.tx + 0.5) * TILE_SIZE, (sp.ty + 0.5) * TILE_SIZE]);
      if (q.catch?.zone === 'lakeside') for (const [dx, dy] of q.catch.spots) pts.push([q.id, cx + dx, cy + dy]);
    }
    for (const e of ZONE_CONFIGS.lakeside.enemySpawns) pts.push(['enemy', (e.tx + 0.5) * TILE_SIZE, (e.ty + 0.5) * TILE_SIZE]);
    for (const n of ZONE_CONFIGS.lakeside.npcs) pts.push([n.id, n.x, n.y]);
    for (const [id, x, y] of pts) expect(inLake(x, y), `${id} at ${x},${y}`).toBe(false);
  });
});

describe('stage-dependent beat lines', () => {
  it('act1Only indices exist, and later stages drop them with their voice clips', async () => {
    const { ZONE_ENTRY_BEATS, beatForStage } = await import('../StoryScript');
    for (const beat of Object.values(ZONE_ENTRY_BEATS)) {
      if (!beat?.act1Only) continue;
      for (const i of beat.act1Only) expect(beat.lines[i], beat.id).toBeDefined();
      const later = beatForStage(beat, 'act2');
      expect(later.lines.length).toBe(beat.lines.length - beat.act1Only.length);
      expect(later.voice?.length ?? later.lines.length).toBe(later.lines.length);
      expect(beatForStage(beat, 'act1').lines).toEqual(beat.lines);
    }
    // the forest no longer asks for "five shadows" once Mira's task is done
    const forest = beatForStage(ZONE_ENTRY_BEATS.forest!, 'act2');
    expect(forest.lines.some(l => l.includes('Fünf Schatten'))).toBe(false);
  });
});
