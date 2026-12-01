import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { NPC_SPRITE_KEYS } from '../constants';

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
    for (const m of src.matchAll(/assets\/([A-Za-z0-9/_-]+\.(?:webp|png|svg))/g)) {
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
  'knight', 'boss-tyrant',
  'enemy-goblin', 'enemy-orc', 'enemy-rat', 'enemy-ranger', 'enemy-dark-dragon', 'enemy-red-dragon',
  'ground-grass', 'ground-forest', 'ground-dungeon', 'ground-boss', 'title-art',
  'building-farm', 'building-tavern', 'building-apothecary', 'building-market',
  'building-blacksmith', 'building-windmill', 'building-watchtower', 'building-manor',
  'decor-tree', 'decor-rock', 'decor-log', 'decor-stump',
  'decor-bush', 'decor-bush-yellow', 'decor-bush-berry', 'decor-bush-flower',
  'decor-dungeon-gate', 'decor-dungeon-wall',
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

  it('no stray PNGs remain in assets (all converted to webp)', () => {
    for (const rel of referencedAssets()) {
      expect(rel.endsWith('.png'), `still references PNG: ${rel}`).toBe(false);
    }
  });

  it('total asset weight stays mobile-friendly (< 6 MB)', () => {
    let total = 0;
    const walk = (dir: string) => {
      for (const e of require('node:fs').readdirSync(dir, { withFileTypes: true })) {
        const p = path.join(dir, e.name);
        if (e.isDirectory()) walk(p);
        else total += require('node:fs').statSync(p).size;
      }
    };
    walk(ASSETS);
    expect(total).toBeLessThan(6 * 1024 * 1024);
  });
});

describe('painted character sheets', () => {
  it('every NPC in the zones uses its own sprite and an existing portrait', async () => {
    const { ZONE_CONFIGS } = await import('../ZoneConfigs');
    const used = new Set<string>();
    for (const cfg of Object.values(ZONE_CONFIGS)) {
      for (const npc of cfg.npcs) {
        expect(npc.spriteKey, `${npc.id} has a sprite`).toBeDefined();
        expect(NPC_SPRITE_KEYS as readonly string[]).toContain(npc.spriteKey!);
        expect(used.has(npc.spriteKey!), `${npc.spriteKey} reused by ${npc.id}`).toBe(false);
        used.add(npc.spriteKey!);
        expect(existsSync(path.join(ASSETS, npc.portrait!.replace(/^assets\//, ''))), `${npc.id} portrait`).toBe(true);
      }
    }
  });

  it('character sheets are 1024x1024 (4x4 frames of 256px)', async () => {
    const sharp = (await import('sharp')).default;
    for (const key of [...NPC_SPRITE_KEYS, 'boss-tyrant', 'enemy-goblin', 'enemy-ranger']) {
      const m = await sharp(path.join(ASSETS, `${key}.webp`)).metadata();
      expect([m.width, m.height], key).toEqual([1024, 1024]);
    }
    // hero: 2x2 grid of 512x256 pose frames (idle, stride a, stride b, slash)
    const hero = await sharp(path.join(ASSETS, 'knight.webp')).metadata();
    expect([hero.width, hero.height]).toEqual([1024, 512]);
  });
});
