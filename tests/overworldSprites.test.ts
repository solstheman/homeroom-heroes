import { describe, it, expect } from 'vitest';
import {
  compileSpriteGrid,
  getAllHeroPlayerGrids,
  getAllNpcGrids,
  getAllPlayerGrids,
  getAllTileGrids,
  getNpcSpriteRects,
  getPlayerSpriteRects,
  getTileSpriteRects,
  mirrorSpriteGrid,
  SPRITE_SIZE,
} from '../src/models/overworldSprites';
import { HERO_CATALOG, OVERWORLD_MAP } from '../src/data/catalogs';
import {
  DEFAULT_OVERWORLD_LEADER_ID,
  normalizeOverworldLeaderId,
} from '../src/engine/overworldEngine';
import {
  createInitialRun,
  deserializeRun,
  serializeRun,
  setOverworldLeader,
} from '../src/engine/runManager';
import type { OverworldDirection, OverworldTileType } from '../src/models/types';

const ALL_DIRECTIONS: OverworldDirection[] = ['UP', 'DOWN', 'LEFT', 'RIGHT'];
const ALL_TILE_TYPES: OverworldTileType[] = [
  'floor',
  'wall',
  'hallway',
  'grass',
  'locker',
  'desk',
  'chalkboard',
  'courtyard',
  'carpet',
  'door',
];

describe('Overworld 16x16 sprite compiler & grid validation', () => {
  it('validates every hero player, NPC, and terrain grid is strictly 16x16 and compiles cleanly', () => {
    const allHeroGrids = getAllHeroPlayerGrids();
    for (const hero of HERO_CATALOG) {
      const heroGrids = allHeroGrids[hero.id];
      expect(heroGrids).toBeDefined();
      for (const dir of ALL_DIRECTIONS) {
        for (const frame of [0, 1] as const) {
          const grid = heroGrids[dir][frame];
          expect(grid).toHaveLength(SPRITE_SIZE);
          for (const row of grid) {
            expect(row).toHaveLength(SPRITE_SIZE);
          }
          const rects = getPlayerSpriteRects(dir, frame, hero.id);
          expect(rects.length).toBeGreaterThan(0);
        }
        expect(getPlayerSpriteRects(dir, 0, hero.id)).not.toEqual(
          getPlayerSpriteRects(dir, 1, hero.id)
        );
      }
      expect(heroGrids.RIGHT[0]).toEqual(mirrorSpriteGrid(heroGrids.LEFT[0]));
      expect(heroGrids.RIGHT[1]).toEqual(mirrorSpriteGrid(heroGrids.LEFT[1]));
    }

    expect(getPlayerSpriteRects('DOWN', 0, 'leo')).not.toEqual(
      getPlayerSpriteRects('DOWN', 0, 'maya')
    );
    expect(getPlayerSpriteRects('DOWN', 0, 'leo')).not.toEqual(
      getPlayerSpriteRects('DOWN', 0, 'sam')
    );
    expect(getPlayerSpriteRects('DOWN', 0, 'maya')).not.toEqual(
      getPlayerSpriteRects('DOWN', 0, 'sam')
    );

    expect(getPlayerSpriteRects('DOWN', 0, 'unknown_kid')).toEqual(
      getPlayerSpriteRects('DOWN', 0, 'leo')
    );
    expect(getAllPlayerGrids('unknown_kid')).toEqual(getAllPlayerGrids('leo'));

    const npcGrids = getAllNpcGrids();
    for (const node of OVERWORLD_MAP.nodes) {
      expect(npcGrids[node.id]).toBeDefined();
      expect(npcGrids[node.id]).toHaveLength(SPRITE_SIZE);
      for (const row of npcGrids[node.id]) {
        expect(row).toHaveLength(SPRITE_SIZE);
      }
      expect(getNpcSpriteRects(node.id).length).toBeGreaterThan(0);
    }

    const tileGrids = getAllTileGrids();
    for (const tileType of ALL_TILE_TYPES) {
      expect(tileGrids[tileType]).toHaveLength(SPRITE_SIZE);
      for (const row of tileGrids[tileType]) {
        expect(row).toHaveLength(SPRITE_SIZE);
      }
      const rects = getTileSpriteRects(tileType);
      const coveredPixels = rects.reduce((sum, r) => sum + r.width * r.height, 0);
      expect(coveredPixels).toBe(SPRITE_SIZE * SPRITE_SIZE);
    }
  });

  it('run-length encodes contiguous pixels, skips transparency, and mirrors horizontally', () => {
    const sampleGrid = Array.from({ length: SPRITE_SIZE }, (_, idx) =>
      idx === 0 ? '..KKK..RRRR.....' : '................'
    );
    const rects = compileSpriteGrid(sampleGrid);
    expect(rects).toEqual([
      { x: 2, y: 0, width: 3, height: 1, fill: '#161826' },
      { x: 7, y: 0, width: 4, height: 1, fill: '#d9383a' },
    ]);

    const mirrored = mirrorSpriteGrid(sampleGrid);
    expect(mirrored[0]).toBe('.....RRRR..KKK..');
  });

  it('rejects malformed dimensions and unknown palette keys and falls back for unknown NPC IDs', () => {
    expect(() => compileSpriteGrid(['................'])).toThrow(
      'Expected 16 rows, received 1.'
    );

    const badRowGrid = Array.from({ length: SPRITE_SIZE }, (_, idx) =>
      idx === 3 ? '....' : '................'
    );
    expect(() => compileSpriteGrid(badRowGrid)).toThrow(
      'Row 3 expected length 16, received 4.'
    );

    const unknownKeyGrid = Array.from({ length: SPRITE_SIZE }, (_, idx) =>
      idx === 0 ? 'V...............' : '................'
    );
    expect(() => compileSpriteGrid(unknownKeyGrid)).toThrow(
      "Unknown palette key 'V' at (0,0)."
    );

    const fallbackRects = getNpcSpriteRects('future_skater_clique');
    expect(fallbackRects.length).toBeGreaterThan(0);
    expect(fallbackRects).not.toEqual(getNpcSpriteRects('node_administration'));
  });
});

describe('Overworld leader selection & persistence', () => {
  it('defaults to leo, supports choosing maya or sam, and normalizes unknown or missing leader IDs', () => {
    expect(DEFAULT_OVERWORLD_LEADER_ID).toBe('leo');
    expect(normalizeOverworldLeaderId(undefined)).toBe('leo');
    expect(normalizeOverworldLeaderId('')).toBe('leo');
    expect(normalizeOverworldLeaderId('not_a_hero')).toBe('leo');
    expect(normalizeOverworldLeaderId('maya')).toBe('maya');
    expect(normalizeOverworldLeaderId('sam')).toBe('sam');

    const defaultRun = createInitialRun();
    expect(defaultRun.overworld.leaderKidId).toBe('leo');

    const mayaRun = createInitialRun('maya');
    expect(mayaRun.overworld.leaderKidId).toBe('maya');

    const switchedToSam = setOverworldLeader(mayaRun, 'sam');
    expect(switchedToSam.overworld.leaderKidId).toBe('sam');
    expect(switchedToSam.squad).toEqual(mayaRun.squad);

    const invalidSwitch = setOverworldLeader(switchedToSam, 'invalid');
    expect(invalidSwitch.overworld.leaderKidId).toBe('leo');

    const roundTripped = deserializeRun(serializeRun(switchedToSam));
    expect(roundTripped.overworld.leaderKidId).toBe('sam');

    const legacyWithoutLeader = JSON.parse(serializeRun(switchedToSam));
    delete legacyWithoutLeader.overworld.leaderKidId;
    const restoredLegacy = deserializeRun(JSON.stringify(legacyWithoutLeader));
    expect(restoredLegacy.overworld.leaderKidId).toBe('leo');
  });
});
