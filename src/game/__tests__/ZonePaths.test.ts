import { describe, it, expect } from 'vitest';
import { buildWalkMask, reachableTiles, zonePathTargets, solidRects, PATH_TILES } from '../ZonePaths';
import { ZONE_CONFIGS } from '../ZoneConfigs';
import { SIDE_QUESTS, ARTHOS_TRACES } from '../StoryScript';
import { TILE_SIZE } from '../constants';

const N = PATH_TILES;
const pathZones = (['forest', 'lakeside'] as const);

describe('fixed paths (forest, Silberufer)', () => {
  for (const zone of pathZones) {
    const cfg = ZONE_CONFIGS[zone];
    const targets = zonePathTargets(zone, cfg, { traces: ARTHOS_TRACES, quests: SIDE_QUESTS }, TILE_SIZE);
    const { mask } = buildWalkMask(cfg.paths!, cfg.clearings ?? [], targets);
    const [sx, sy] = cfg.paths!.road[0];
    const reach = reachableTiles(mask, N, sx, sy);

    describe(zone, () => {
      it('has a path spec', () => expect(cfg.paths).toBeDefined());

      it('every NPC, enemy, quest spot, shard and trace is reachable on foot', () => {
        for (const [x, y] of targets) {
          const tx = Math.max(0, Math.min(N - 1, x)), ty = Math.max(0, Math.min(N - 1, y));
          expect(reach[ty * N + tx], `${zone} ${tx},${ty}`).toBe(1);
        }
      });

      it('the road connects every exit', () => {
        for (const dir of Object.keys(cfg.transitions) as Array<'east' | 'west'>) {
          const x = dir === 'east' ? N - 1 : 0;
          expect(reach[22 * N + x], `${zone} ${dir} exit`).toBe(1);
        }
      });

      it('is no open rectangle any more: dense forest covers a good part of it', () => {
        let walk = 0;
        for (let i = 0; i < N * N; i++) walk += mask[i];
        const share = walk / (N * N);
        expect(share).toBeGreaterThan(0.25);
        expect(share).toBeLessThan(0.7);
      });

      it('the forest blockers merge into few bodies', () => {
        expect(solidRects(mask).length).toBeLessThan(260);
      });
    });
  }
});
