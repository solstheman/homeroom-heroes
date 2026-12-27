import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, it, expect } from 'vitest';
import {
  compileSpriteGrid,
  getAllNpcGrids,
  getAllPlayerGrids,
  getAllTileGrids,
  getNpcSpriteRects,
  getPlayerSpriteRects,
  getTileSpriteRects,
  mirrorSpriteGrid,
  SPRITE_SIZE,
} from '../src/models/overworldSprites';
import { OVERWORLD_MAP } from '../src/data/catalogs';
import {
  createInitialRun,
  updateOverworldState,
} from '../src/engine/runManager';
import {
  OverworldNpcSprite,
  OverworldPlayerSprite,
  OverworldTileSprite,
} from '../src/components/OverworldSprites';
import { OverworldScreen } from '../src/components/OverworldScreen';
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
  it('validates every player, NPC, and terrain grid is strictly 16x16 and compiles cleanly', () => {
    const playerGrids = getAllPlayerGrids();
    for (const dir of ALL_DIRECTIONS) {
      for (const frame of [0, 1] as const) {
        const grid = playerGrids[dir][frame];
        expect(grid).toHaveLength(SPRITE_SIZE);
        for (const row of grid) {
          expect(row).toHaveLength(SPRITE_SIZE);
        }
        const rects = getPlayerSpriteRects(dir, frame);
        expect(rects.length).toBeGreaterThan(0);
      }
      expect(getPlayerSpriteRects(dir, 0)).not.toEqual(
        getPlayerSpriteRects(dir, 1)
      );
    }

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

    const playerGrids = getAllPlayerGrids();
    expect(playerGrids.RIGHT[0]).toEqual(mirrorSpriteGrid(playerGrids.LEFT[0]));
    expect(playerGrids.RIGHT[1]).toEqual(mirrorSpriteGrid(playerGrids.LEFT[1]));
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
      idx === 0 ? 'Z...............' : '................'
    );
    expect(() => compileSpriteGrid(unknownKeyGrid)).toThrow(
      "Unknown palette key 'Z' at (0,0)."
    );

    const fallbackRects = getNpcSpriteRects('future_skater_clique');
    expect(fallbackRects.length).toBeGreaterThan(0);
    expect(fallbackRects).not.toEqual(getNpcSpriteRects('node_administration'));
  });
});

describe('Overworld pixel sprite components & OverworldScreen rendering', () => {
  it('renders crispEdges SVG sprites for tiles, directional player, and NPCs', () => {
    const tileHtml = renderToStaticMarkup(
      React.createElement(OverworldTileSprite, { tileType: 'grass' })
    );
    expect(tileHtml).toContain('viewBox="0 0 16 16"');
    expect(tileHtml).toContain('shape-rendering="crispEdges"');
    expect(tileHtml).toContain('<rect');

    const playerHtml = renderToStaticMarkup(
      React.createElement(OverworldPlayerSprite, {
        facing: 'LEFT',
        stepFrame: 1,
      })
    );
    expect(playerHtml).toContain('aria-label="Hero facing left"');
    expect(playerHtml).toContain('shape-rendering="crispEdges"');

    const npcHtml = renderToStaticMarkup(
      React.createElement(OverworldNpcSprite, {
        nodeId: 'node_administration',
        label: 'Principal',
      })
    );
    expect(npcHtml).toContain('aria-label="Principal"');
    expect(npcHtml).toContain('shape-rendering="crispEdges"');
  });

  it('renders pixel sprites on OverworldScreen and shows the ! alert bubble when adjacent to a rival', () => {
    const initial = createInitialRun();
    const awayHtml = renderToStaticMarkup(
      React.createElement(OverworldScreen, {
        run: initial,
        isMuted: false,
        onToggleMute: () => {},
        onOpenSettings: () => {},
        onUpdateOverworld: () => {},
        onStartEncounter: () => {},
        onReturnToTitle: () => {},
      })
    );
    expect(awayHtml).toContain('ow-tile-svg');
    expect(awayHtml).toContain('ow-player-svg');
    expect(awayHtml).toContain('ow-npc-svg');
    expect(awayHtml).toContain('ow-legend-sprite');
    expect(awayHtml).not.toContain('ow-alert-bubble');

    const nextToHallPatrol = updateOverworldState(initial, {
      ...initial.overworld,
      playerPosition: { x: 8, y: 3 },
      playerFacing: 'UP',
    });
    const adjacentHtml = renderToStaticMarkup(
      React.createElement(OverworldScreen, {
        run: nextToHallPatrol,
        isMuted: false,
        onToggleMute: () => {},
        onOpenSettings: () => {},
        onUpdateOverworld: () => {},
        onStartEncounter: () => {},
        onReturnToTitle: () => {},
      })
    );
    expect(adjacentHtml).toContain('ow-alert-bubble');
    expect(adjacentHtml).toContain('ow-action-sprite');
  });
});
