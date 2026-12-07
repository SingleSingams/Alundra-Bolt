import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { NPC_SPRITE_KEYS, DRESSING, DRESSING_KEYS, ENEMY_WALK_FRAMES, ENEMY_ATTACK_FRAMES, HERO_VIEWS, HERO_WALK_FRAMES, HERO_WALK_FRAME_W, HERO_WALK_FRAME_H, HERO_ATTACK_VIEWS, HERO_ATTACK_FRAMES, HERO_ATTACK_FRAME_W, HERO_ATTACK_FRAME_H } from '../constants';

const ASSETS = path.resolve(__dirname, '../../../public/assets');

/** Collect every `assets/...` reference from the given source files. */
function referencedAssets(): string[] {
  const files = [
    'LoadingScene.ts', 'StoryScript.ts', 'MainScene.ts', 'ZoneConfigs.ts',
  ].map(f => path.resolve(__dirname, '..', f));
  const refs = new Set<string>();
  for (const file of files) {
    const src = readFileSync(file, 'utf8');
    // literal paths: assets/foo/bar.webp
    for (const m of src.matchAll(/assets\/([A-Za-z0-9/_-]+\.(?:webp|png|svg|mp3))/g)) {
      refs.add(m[1]);
    }
    // template-string sheet/image loads: `assets/${key}.webp` with key lists
    // are covered by the explicit key arrays below.
  }
  return [...refs];
}

/** Keys loaded via template strings in LoadingScene (kept in sync by hand —
 *  the test fails loudly if any file goes missing). */
const TEMPLATE_KEYS = [
  ...NPC_SPRITE_KEYS,
  'knight', 'knight-walk', 'knight-attacks', 'boss-tyrant',
  'enemy-goblin', 'enemy-orc', 'enemy-rat', 'enemy-ranger', 'enemy-dark-dragon', 'enemy-red-dragon',
  'ground-grass', 'ground-forest', 'ground-dungeon', 'ground-boss', 'title-art',
  'building-farm', 'building-tavern', 'building-apothecary', 'building-market',
  'building-blacksmith', 'building-windmill', 'building-watchtower', 'building-manor',
  'decor-tree', 'decor-rock', 'decor-log', 'decor-stump',
  'decor-bush', 'decor-bush-yellow', 'decor-bush-berry', 'decor-bush-flower',
  'decor-dungeon-gate', 'decor-dungeon-wall',
  ...DRESSING_KEYS,
];

describe('asset files', () => {
  it('every literally referenced asset exists on disk', () => {
    for (const rel of referencedAssets()) {
      expect(existsSync(path.join(ASSETS, rel)), `missing public/assets/${rel}`).toBe(true);
    }
  });

  it('every template-loaded sheet/image exists as .webp', () => {
    for (const key of TEMPLATE_KEYS) {
      expect(existsSync(path.join(ASSETS, `${key}.webp`)), `missing ${key}.webp`).toBe(true);
    }
  });

  it('every voice clip referenced from the story exists', async () => {
    const S = await import('../StoryScript');
    const beats = [S.BOSS_INTRO, S.ARTHOS_FAREWELL, S.SHIELD_REVELATION, S.ALL_SHARDS_BEAT, ...Object.values(S.ZONE_ENTRY_BEATS)];
    const clips = [
      ...S.INTRO_VOICE, ...S.INTRO_PANELS.map(p => p.voice).filter(Boolean) as string[],
      ...beats.flatMap(b => b?.voice ?? []), ...S.EPILOGUE_VOICE, S.BOSS_PHASE3_VOICE,
      ...S.SIDE_QUESTS.flatMap(q => q.doneVoice ?? []),
      ...Object.values(S.SHARD_MEMORIES).flatMap(m => m.voice ?? []),
      ...Object.values(S.STORY_NPC_VOICE).flatMap(st => Object.values(st).flat() as string[]),
    ].filter(Boolean);
    expect(clips.length).toBeGreaterThan(40);
    for (const v of clips) expect(existsSync(path.join(ASSETS, v.replace(/^assets\//, ''))), v).toBe(true);
  });

  it('voiced dialogs have exactly one clip per line', async () => {
    const S = await import('../StoryScript');
    const beats = [S.BOSS_INTRO, S.ARTHOS_FAREWELL, S.SHIELD_REVELATION, S.ALL_SHARDS_BEAT, ...Object.values(S.ZONE_ENTRY_BEATS)];
    for (const b of beats) if (b?.voice) expect(b.voice.length, b.id).toBe(b.lines.length);
    expect(S.EPILOGUE_VOICE.length).toBe(S.EPILOGUE.length);
    for (const q of S.SIDE_QUESTS) if (q.doneVoice) expect(q.doneVoice.length, q.id).toBe(q.doneLines.length);
    for (const [id, m] of Object.entries(S.SHARD_MEMORIES)) if (m.voice) expect(m.voice.length, id).toBe(m.lines.length);
    for (const [npc, stages] of Object.entries(S.STORY_NPC_VOICE))
      for (const [stage, v] of Object.entries(stages)) {
        const lines = (S.STORY_NPC_LINES[npc] as Record<string, string[]>)[stage];
        expect(v?.length, `${npc}/${stage}`).toBe(lines.length);
      }
  });

  it('no stray PNGs remain in assets (all converted to webp)', () => {
    for (const rel of referencedAssets()) {
      expect(rel.endsWith('.png'), `still references PNG: ${rel}`).toBe(false);
    }
  });

  // music and ambience loops are streamed while playing (MusicPlayer), not
  // loaded up front — they get their own budget
  const isStreamed = (p: string) => p.includes(`${path.sep}music${path.sep}`) || p.includes(`${path.sep}voice${path.sep}`)
    || path.basename(p).startsWith('amb-');
  const weigh = (streamed: boolean) => {
    let total = 0;
    const walk = (dir: string) => {
      for (const e of require('node:fs').readdirSync(dir, { withFileTypes: true })) {
        const p = path.join(dir, e.name);
        if (e.isDirectory()) walk(p);
        else if (isStreamed(p) === streamed) total += require('node:fs').statSync(p).size;
      }
    };
    walk(ASSETS);
    return total;
  };

  it('total asset weight stays mobile-friendly (< 7 MB loaded up front)', () => {
    expect(weigh(false)).toBeLessThan(7 * 1024 * 1024);
  });

  it('the streamed audio (music, ambience, voice) stays reasonable (< 16 MB for the APK)', () => {
    expect(weigh(true)).toBeLessThan(16 * 1024 * 1024);
  });

  it('every sampled effect and every music track exists', async () => {
    const { SFX_FILES } = await import('../SoundSystem');
    const { MUSIC_TRACKS } = await import('../MusicPlayer');
    const fs = require('node:fs');
    for (const n of SFX_FILES) expect(fs.existsSync(path.join(ASSETS, 'sfx', `${n}.mp3`)), n).toBe(true);
    for (const t of Object.values(MUSIC_TRACKS)) expect(fs.existsSync(path.join(ASSETS, 'music', `${t.file}.mp3`)), t.file).toBe(true);
    for (const a of ['village', 'forest', 'lake', 'dungeon']) expect(fs.existsSync(path.join(ASSETS, 'sfx', `amb-${a}.mp3`)), a).toBe(true);
  });
});

describe('painted character sheets', () => {
  it('every NPC in the zones uses its own sprite and an existing portrait', async () => {
    const { ZONE_CONFIGS } = await import('../ZoneConfigs');
    // sprite → the one character it belongs to (a character may appear in
    // two zones, e.g. Jasper moves home after his quest)
    const used = new Map<string, string>();
    for (const cfg of Object.values(ZONE_CONFIGS)) {
      for (const npc of cfg.npcs) {
        expect(npc.spriteKey, `${npc.id} has a sprite`).toBeDefined();
        expect(NPC_SPRITE_KEYS as readonly string[]).toContain(npc.spriteKey!);
        expect(used.get(npc.spriteKey!) ?? npc.id, `${npc.spriteKey} reused by ${npc.id}`).toBe(npc.id);
        used.set(npc.spriteKey!, npc.id);
        expect(existsSync(path.join(ASSETS, npc.portrait!.replace(/^assets\//, ''))), `${npc.id} portrait`).toBe(true);
      }
    }
  });

  it('single-pose character sheets are one 256px frame (motion is procedural)', async () => {
    const sharp = (await import('sharp')).default;
    for (const key of [...NPC_SPRITE_KEYS, 'boss-tyrant']) {
      const m = await sharp(path.join(ASSETS, `${key}.webp`)).metadata();
      expect([m.width, m.height], key).toEqual([256, 256]);
    }
    // hero: 2x2 grid of 512x256 pose frames (idle, stride a, stride b, slash)
    const hero = await sharp(path.join(ASSETS, 'knight.webp')).metadata();
    expect([hero.width, hero.height]).toEqual([1024, 512]);
  });

  it('enemy sheets: one row of 256px frames — idle, optional walk cycle, optional strike', async () => {
    const sharp = (await import('sharp')).default;
    const allowed = [1, 1 + ENEMY_WALK_FRAMES, 1 + ENEMY_WALK_FRAMES + ENEMY_ATTACK_FRAMES].map(n => n * 256);
    for (const key of ['enemy-goblin', 'enemy-orc', 'enemy-rat', 'enemy-ranger', 'enemy-wolf', 'enemy-crab', 'enemy-guardian', 'enemy-dark-dragon', 'enemy-red-dragon']) {
      const m = await sharp(path.join(ASSETS, `${key}.webp`)).metadata();
      expect(m.height, key).toBe(256);
      expect(allowed, `${key} is ${m.width}px wide`).toContain(m.width);
      expect(m.width, key).toBeLessThanOrEqual(4096);
    }
  });

  it('hero walk sheet: one row per view, walk frames + idle column', async () => {
    const sharp = (await import('sharp')).default;
    const m = await sharp(path.join(ASSETS, 'knight-walk.webp')).metadata();
    expect([m.width, m.height]).toEqual([(HERO_WALK_FRAMES + 1) * HERO_WALK_FRAME_W, HERO_VIEWS.length * HERO_WALK_FRAME_H]);
    // same frame height as knight.webp, so KNIGHT_SCALE and the feet origin match
    expect(HERO_WALK_FRAME_H).toBe(256);
    // stays within the 4096px texture limit of mobile GPUs
    expect(m.width).toBeLessThanOrEqual(4096);
  });
});

describe('hero strike sheet', () => {
  it('one row per attack view, frames share the walk sheet\'s feet origin', async () => {
    const sharp = (await import('sharp')).default;
    const m = await sharp(path.join(ASSETS, 'knight-attacks.webp')).metadata();
    expect([m.width, m.height]).toEqual([HERO_ATTACK_FRAMES * HERO_ATTACK_FRAME_W, HERO_ATTACK_VIEWS.length * HERO_ATTACK_FRAME_H]);
    expect(m.width).toBeLessThanOrEqual(4096);
    // feet at 0.875 of the frame height in every hero sheet -> one sprite origin
    expect(336 / HERO_ATTACK_FRAME_H).toBeCloseTo(224 / HERO_WALK_FRAME_H);
  });
});

describe('world dressing props', () => {
  it('every prop has a sane display size and footprint', () => {
    for (const key of DRESSING_KEYS) {
      const spec = DRESSING[key];
      expect(spec.width, key).toBeGreaterThan(8);
      expect(spec.width, key).toBeLessThan(120);
      if (spec.block) {
        const [w, h] = spec.block;
        // the collision box never exceeds the painted prop
        expect(w, key).toBeLessThanOrEqual(spec.width);
        expect(h, key).toBeGreaterThan(0);
        expect(h, key).toBeLessThanOrEqual(32);
      }
    }
  });

  it('small ground cover is walk-through (never blocks paths)', () => {
    for (const key of ['decor-grass-tuft', 'decor-tall-grass', 'decor-flowers-blue', 'decor-mushrooms', 'decor-fern', 'decor-bones', 'decor-rubble']) {
      expect(DRESSING[key]?.block, key).toBeUndefined();
    }
  });
});
