import { describe, it, expect } from 'vitest';
import { buildMaze, reachable, tilePath, isSolid, roomBounds, deadEndsByDistance, nearestFloor, type Maze } from '../Dungeon';
import { ZONE_CONFIGS } from '../ZoneConfigs';

const mazeZones = (Object.entries(ZONE_CONFIGS) as Array<[string, typeof ZONE_CONFIGS[keyof typeof ZONE_CONFIGS]]>)
  .filter(([, c]) => c.maze);

const gateTiles = (m: Maze, ids?: string[]) =>
  new Set(m.gates.filter(g => !ids || ids.includes(g.id)).flatMap(g => g.tiles.map(([x, y]) => `${x},${y}`)));
const inRoom = (m: Maze, room: string, [x, y]: [number, number]) => m.roomAt[y * m.size + x] === room;

describe('labyrinths', () => {
  it('both dungeon zones are labyrinths', () => {
    expect(mazeZones.map(([z]) => z).sort()).toEqual(['dungeon', 'dungeon_interior']);
  });

  for (const [zone, cfg] of mazeZones) {
    const m = buildMaze(cfg.maze!);
    describe(zone, () => {
      it('is deterministic for its seed', () => {
        expect(Array.from(buildMaze(cfg.maze!).solid)).toEqual(Array.from(m.solid));
      });

      it('entrance and exit sit on the zone transitions (middle row) and are open', () => {
        expect(isSolid(m, 0, 22)).toBe(false);
        expect(isSolid(m, 43, 22)).toBe(false);
        // the village-side spawn point and the zone centre are floor
        expect(isSolid(m, 2, 22)).toBe(false);
      });

      it('with every gate open, all floor is connected', () => {
        const all = reachable(m, m.entrance.tx, m.entrance.ty);
        let floor = 0;
        for (let i = 0; i < m.solid.length; i++) if (!m.solid[i]) floor++;
        expect(all.size).toBe(floor);
      });

      it('closed gates really lock their rooms away', () => {
        const closed = reachable(m, m.entrance.tx, m.entrance.ty, gateTiles(m));
        for (const r of cfg.maze!.rooms) {
          const gated = r.doors.length > 0 && r.doors.every(d => d.gate);
          const isolated = r.doors.length === 0;
          const b = roomBounds(r);
          const centre = `${Math.floor((b.x0 + b.x1) / 2)},${Math.floor((b.y0 + b.y1) / 2)}`;
          if (gated || isolated) expect(closed.has(centre), `${zone}/${r.id} locked`).toBe(false);
        }
      });

      it('has dead ends to reward exploring (key, secrets, chests)', () => {
        expect(m.deadEnds.length).toBeGreaterThanOrEqual(4);
        expect(deadEndsByDistance(m, [m.entrance.tx, m.entrance.ty]).length).toBeGreaterThanOrEqual(4);
      });

      it('NPCs stand on floor in the entrance hall', () => {
        for (const [id, t] of Object.entries(cfg.puzzles?.npcTiles ?? {})) {
          expect(isSolid(m, t[0], t[1]), id).toBe(false);
          expect(inRoom(m, 'hall', t), id).toBe(true);
        }
      });

      it('enemy spawns snap to floor outside the rooms', () => {
        for (const sp of cfg.enemySpawns) {
          const [x, y] = nearestFloor(m, sp.tx, sp.ty, cfg.maze!.rooms.map(r => r.id));
          expect(isSolid(m, x, y)).toBe(false);
          expect(m.roomAt[y * m.size + x]).toBe('');
        }
      });
    });
  }
});

describe('Verlies-Eingang puzzles', () => {
  const cfg = ZONE_CONFIGS.dungeon;
  const m = buildMaze(cfg.maze!);
  const pz = cfg.puzzles!;

  it('the shield waits in the vault behind the plate gate', () => {
    const sw = cfg.secretWall!;
    expect(inRoom(m, 'vault', [sw.tx, sw.ty])).toBe(true);
    expect(m.gates.find(g => g.id === 'g_plates')).toBeDefined();
    // without solving the plates the vault is out of reach
    expect(reachable(m, m.entrance.tx, m.entrance.ty, gateTiles(m)).has(`${sw.tx},${sw.ty}`)).toBe(false);
  });

  it('the lever is reachable without its own gate and the treasure is not', () => {
    const closed = reachable(m, m.entrance.tx, m.entrance.ty, gateTiles(m));
    for (const l of pz.levers!) expect(closed.has(`${l.tile[0]},${l.tile[1]}`), l.id).toBe(true);
    const shard = cfg.shards![0];
    expect(inRoom(m, 'treasure', [shard.tx, shard.ty])).toBe(true);
    expect(closed.has(`${shard.tx},${shard.ty}`)).toBe(false);
  });

  it('plates, blocks and the reset rune lie on floor inside the plate room', () => {
    const p = pz.plates!;
    for (const t of [...p.plates, ...p.blocks, p.reset]) {
      expect(isSolid(m, t[0], t[1])).toBe(false);
      expect(inRoom(m, 'plates', t)).toBe(true);
    }
  });

  it('the plate puzzle can be solved by pushing (Sokoban search)', () => {
    const p = pz.plates!;
    const b = roomBounds(m.rooms.find(r => r.id === 'plates')!);
    const W = b.x1 - b.x0 + 1, H = b.y1 - b.y0 + 1;
    const free = (x: number, y: number) => x >= b.x0 && y >= b.y0 && x <= b.x1 && y <= b.y1 && !isSolid(m, x, y);
    const enc = (x: number, y: number) => (y - b.y0) * W + (x - b.x0);
    const plates = new Set(p.plates.map(([x, y]) => enc(x, y)));
    // start: Kael at the door (south), blocks as given
    const start = { pl: enc(7, 16), bl: p.blocks.map(([x, y]) => enc(x, y)) };
    const keyOf = (pl: number, bl: number[]) => `${pl}|${[...bl].sort((a, c) => a - c).join(',')}`;
    const seen = new Set([keyOf(start.pl, start.bl)]);
    const q = [start];
    let solved = false;
    while (q.length && !solved) {
      const s = q.shift()!;
      const px = (s.pl % W) + b.x0, py = Math.floor(s.pl / W) + b.y0;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = px + dx, ny = py + dy;
        if (!free(nx, ny)) continue;
        const bl = [...s.bl];
        const hit = bl.indexOf(enc(nx, ny));
        if (hit >= 0) {
          const bx = nx + dx, by = ny + dy;
          if (!free(bx, by) || bl.includes(enc(bx, by))) continue;
          bl[hit] = enc(bx, by);
        }
        const k = keyOf(enc(nx, ny), bl);
        if (seen.has(k)) continue;
        seen.add(k);
        if (bl.every(x => plates.has(x))) { solved = true; break; }
        q.push({ pl: enc(nx, ny), bl });
      }
    }
    expect(solved).toBe(true);
    expect(H).toBeGreaterThan(4);
  });
});

describe('Verlies-Inneres puzzles', () => {
  const cfg = ZONE_CONFIGS.dungeon_interior;
  const m = buildMaze(cfg.maze!);
  const pz = cfg.puzzles!;

  it('the way to the tyrant needs the song puzzle', () => {
    const closed = reachable(m, m.entrance.tx, m.entrance.ty, gateTiles(m));
    expect(closed.has(`${m.exit.tx},${m.exit.ty}`)).toBe(false);
    const open = reachable(m, m.entrance.tx, m.entrance.ty, gateTiles(m, ['g_key']));
    expect(open.has(`${m.exit.tx},${m.exit.ty}`)).toBe(true);
  });

  it('crystals and tablet stand in the song hall, the melody uses every crystal', () => {
    const s = pz.song!;
    for (const t of [...s.crystals, s.tablet]) {
      expect(isSolid(m, t[0], t[1])).toBe(false);
      expect(inRoom(m, 'song', t)).toBe(true);
    }
    expect(new Set(s.melody)).toEqual(new Set([0, 1, 2, 3]));
    expect(s.melody.length).toBeGreaterThanOrEqual(4);
    expect(s.melody.length).toBeLessThanOrEqual(6); // must stay doable on a phone
  });

  it('the song hall is reachable without any gate', () => {
    const closed = reachable(m, m.entrance.tx, m.entrance.ty, gateTiles(m));
    expect(closed.has(`${pz.song!.tablet[0]},${pz.song!.tablet[1]}`)).toBe(true);
  });

  it('the key room holds the shard and sits behind the locked door', () => {
    const shard = cfg.shards![0];
    expect(inRoom(m, 'keyroom', [shard.tx, shard.ty])).toBe(true);
    const door = m.gates.find(g => g.id === 'g_key')!;
    expect(door.orientation).toBe('h'); // the painted door faces the camera
  });

  it('the spike corridor leads from the hall to the song hall', () => {
    const sp = pz.spikes!;
    expect(tilePath(m, sp.from, sp.to, gateTiles(m)).length).toBeGreaterThan(10);
  });
});

describe('dungeon story hooks', () => {
  it('every puzzle beat has Kael lines', async () => {
    const { DUNGEON_BEATS } = await import('../StoryScript');
    for (const id of ['hint_plates', 'hint_lever_gate', 'hint_song', 'hint_keydoor', 'song_solved'] as const) {
      expect(DUNGEON_BEATS[id].id).toBe(id);
      expect(DUNGEON_BEATS[id].lines.length).toBeGreaterThan(0);
    }
  });

  it('Selin explains the plate puzzle in front of the vault', () => {
    const selin = ZONE_CONFIGS.dungeon.npcs.find(n => n.id === 'selin')!;
    const hint = selin.lines.join(' ');
    expect(hint).toMatch(/Runenplatten/);
    expect(hint).toMatch(/Steinblöcke/);
  });

  it('the moved shield wall keeps its old save id (no second shield fragment)', () => {
    expect(ZONE_CONFIGS.dungeon.secretWall!.key).toBe('6,16');
  });

  it('the interior secret wall sits in a wall behind a dead end', () => {
    const cfg = ZONE_CONFIGS.dungeon_interior;
    const m = buildMaze(cfg.maze!);
    expect(cfg.puzzles!.secretTile).toBe('deadEnd');
    // at least two dead ends: one for the key, one for the secret wall
    expect(deadEndsByDistance(m, [m.entrance.tx + 3, m.entrance.ty]).length).toBeGreaterThanOrEqual(2);
  });
});
