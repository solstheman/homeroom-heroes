import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, it, expect, vi } from 'vitest';
import {
  OVERWORLD_MAP,
  ENCOUNTER_CATALOG,
  getEncounterById,
  getOverworldNodeById,
  getOverworldNodeByEncounterId,
} from '../src/data/catalogs';
import {
  createInitialOverworldState,
  findPathToTile,
  getAdjacentEncounterNode,
  getAdjacentPosition,
  getAreaAtPosition,
  getCameraOrigin,
  getDirectionBetween,
  getNodeAtPosition,
  getTileAtOrDefault,
  getTotalClearCount,
  getUniqueClearedCount,
  getVisibleViewportTiles,
  isTilePassable,
  isTileWalkable,
  isWithinMapBounds,
  OVERWORLD_CAMERA_HEIGHT,
  OVERWORLD_CAMERA_WIDTH,
  stepOverworldPlayer,
} from '../src/engine/overworldEngine';
import {
  completeDraftAndReturnToOverworld,
  createInitialRun,
  deserializeRun,
  enterBoosterDraft,
  returnToOverworld,
  serializeRun,
  startEncounterByNodeId,
  updateOverworldState,
} from '../src/engine/runManager';
import type { OverworldMapDefinition } from '../src/models/types';
import {
  createDpadHoldController,
  DPAD_INITIAL_REPEAT_DELAY_MS,
  DPAD_REPEAT_INTERVAL_MS,
} from '../src/engine/dpadRepeat';
import { OverworldScreen } from '../src/components/OverworldScreen';
import { PackDraftScreen } from '../src/components/PackDraftScreen';
import { VictoryDefeatModal } from '../src/components/VictoryDefeatModal';
import { TopHUD } from '../src/components/TopHUD';
import { GameCard } from '../src/components/GameCard';
import { TitleScreen } from '../src/components/TitleScreen';
import { RunCompleteScreen } from '../src/components/RunCompleteScreen';
import { getCardById } from '../src/data/catalogs';

describe('Overworld map data integrity', () => {
  it('defines a valid grid with passable start position and reachable encounter nodes', () => {
    expect(OVERWORLD_MAP.tiles).toHaveLength(OVERWORLD_MAP.height);
    for (const row of OVERWORLD_MAP.tiles) {
      expect(row).toHaveLength(OVERWORLD_MAP.width);
    }

    expect(isTilePassable(OVERWORLD_MAP, OVERWORLD_MAP.startPosition)).toBe(
      true
    );

    const areaIds = new Set(OVERWORLD_MAP.areas.map((a) => a.id));
    expect(OVERWORLD_MAP.nodes).toHaveLength(ENCOUNTER_CATALOG.length);

    for (const node of OVERWORLD_MAP.nodes) {
      expect(areaIds.has(node.areaId)).toBe(true);
      expect(getEncounterById(node.encounterId)).toBeDefined();
      expect(getOverworldNodeById(node.id)).toEqual(node);
      expect(getOverworldNodeByEncounterId(node.encounterId)).toEqual(node);
      expect(isTileWalkable(OVERWORLD_MAP, { x: node.x, y: node.y })).toBe(true);

      const path = findPathToTile(OVERWORLD_MAP, OVERWORLD_MAP.startPosition, {
        x: node.x,
        y: node.y,
      });
      expect(path.length).toBeGreaterThan(0);

      const arrival = path[path.length - 1];
      const dist =
        Math.abs(arrival.x - node.x) + Math.abs(arrival.y - node.y);
      expect(dist).toBe(1);
    }

    expect(() => getOverworldNodeById('missing_node')).toThrow(
      "Overworld node with id 'missing_node' not found in map."
    );
    expect(getOverworldNodeByEncounterId('missing_encounter')).toBeNull();
  });
});

describe('Overworld movement, collision, adjacency, and area detection', () => {
  it('steps in all 4 directions and stops on solid tiles, bounds, and rival nodes', () => {
    let state = createInitialOverworldState();
    expect(state.playerPosition).toEqual(OVERWORLD_MAP.startPosition);
    expect(state.playerFacing).toBe('UP');

    const up = stepOverworldPlayer(state, 'UP');
    expect(up.moved).toBe(true);
    expect(up.bumpedNode).toBeNull();
    expect(up.state.playerPosition).toEqual({ x: 10, y: 19 });
    expect(up.state.playerFacing).toBe('UP');

    const left = stepOverworldPlayer(up.state, 'LEFT');
    expect(left.moved).toBe(true);
    expect(left.state.playerPosition).toEqual({ x: 9, y: 19 });
    expect(left.state.playerFacing).toBe('LEFT');

    const right = stepOverworldPlayer(left.state, 'RIGHT');
    expect(right.moved).toBe(true);
    expect(right.state.playerPosition).toEqual({ x: 10, y: 19 });
    expect(right.state.playerFacing).toBe('RIGHT');

    const down = stepOverworldPlayer(right.state, 'DOWN');
    expect(down.moved).toBe(true);
    expect(down.state.playerPosition).toEqual({ x: 10, y: 20 });
    expect(down.state.playerFacing).toBe('DOWN');

    const downToEdge = stepOverworldPlayer(down.state, 'DOWN');
    expect(downToEdge.moved).toBe(true);
    expect(downToEdge.state.playerPosition).toEqual({ x: 10, y: 21 });

    const hitWall = stepOverworldPlayer(downToEdge.state, 'DOWN');
    expect(hitWall.moved).toBe(false);
    expect(hitWall.bumpedNode).toBeNull();
    expect(hitWall.state.playerPosition).toEqual({ x: 10, y: 21 });
    expect(hitWall.state.playerFacing).toBe('DOWN');

    state = {
      ...state,
      playerPosition: { x: 10, y: 2 },
      playerFacing: 'DOWN',
    };
    const bumpPrincipal = stepOverworldPlayer(state, 'UP');
    expect(bumpPrincipal.moved).toBe(false);
    expect(bumpPrincipal.bumpedNode?.id).toBe('node_administration');
    expect(bumpPrincipal.state.playerPosition).toEqual({ x: 10, y: 2 });
    expect(bumpPrincipal.state.playerFacing).toBe('UP');
  });

  it('handles bounds, solid furniture tiles, direction helpers, and area lookup', () => {
    expect(isWithinMapBounds(OVERWORLD_MAP, { x: -1, y: 0 })).toBe(false);
    expect(isWithinMapBounds(OVERWORLD_MAP, { x: 0, y: 23 })).toBe(false);
    expect(isTileWalkable(OVERWORLD_MAP, { x: -1, y: 0 })).toBe(false);

    expect(isTileWalkable(OVERWORLD_MAP, { x: 2, y: 6 })).toBe(false);
    expect(isTileWalkable(OVERWORLD_MAP, { x: 8, y: 5 })).toBe(false);
    expect(isTileWalkable(OVERWORLD_MAP, { x: 1, y: 9 })).toBe(false);

    expect(isTilePassable(OVERWORLD_MAP, { x: 10, y: 1 })).toBe(false);
    expect(getNodeAtPosition(OVERWORLD_MAP, { x: 10, y: 1 })?.id).toBe(
      'node_administration'
    );

    expect(getDirectionBetween({ x: 2, y: 2 }, { x: 2, y: 2 })).toBeNull();
    expect(getDirectionBetween({ x: 2, y: 2 }, { x: 3, y: 2 })).toBe('RIGHT');
    expect(getDirectionBetween({ x: 2, y: 2 }, { x: 1, y: 2 })).toBe('LEFT');
    expect(getDirectionBetween({ x: 2, y: 2 }, { x: 2, y: 1 })).toBe('UP');
    expect(getDirectionBetween({ x: 2, y: 2 }, { x: 2, y: 3 })).toBe('DOWN');

    expect(getAdjacentPosition({ x: 5, y: 5 }, 'UP')).toEqual({ x: 5, y: 4 });
    expect(getAreaAtPosition(OVERWORLD_MAP, { x: 10, y: 2 })?.id).toBe(
      'main_office'
    );
    expect(getAreaAtPosition(OVERWORLD_MAP, { x: 3, y: 8 })?.id).toBe(
      'math_lab'
    );
    expect(getAreaAtPosition(OVERWORLD_MAP, { x: 16, y: 13 })?.id).toBe(
      'main_hallway'
    );
    expect(getAreaAtPosition(OVERWORLD_MAP, { x: 0, y: 0 })).toBeNull();
  });

  it('prioritizes faced encounter node when multiple nodes are adjacent', () => {
    const customMap: OverworldMapDefinition = {
      id: 'dual_adjacent',
      name: 'Test Yard',
      width: 5,
      height: 5,
      startPosition: { x: 2, y: 2 },
      tiles: Array.from({ length: 5 }, () => Array(5).fill('courtyard')),
      areas: [],
      nodes: [
        {
          id: 'north_node',
          encounterId: 'encounter_1',
          areaId: 'a',
          label: 'North',
          icon: '🦺',
          x: 2,
          y: 1,
          isBoss: false,
          repeatable: true,
        },
        {
          id: 'east_node',
          encounterId: 'encounter_2',
          areaId: 'a',
          label: 'East',
          icon: '📐',
          x: 3,
          y: 2,
          isBoss: false,
          repeatable: true,
        },
      ],
    };

    expect(
      getAdjacentEncounterNode(customMap, { x: 2, y: 2 }, 'RIGHT')?.id
    ).toBe('east_node');
    expect(getAdjacentEncounterNode(customMap, { x: 2, y: 2 }, 'UP')?.id).toBe(
      'north_node'
    );
    expect(
      getAdjacentEncounterNode(customMap, { x: 2, y: 2 }, 'DOWN')?.id
    ).toBe('north_node');
    expect(getAdjacentEncounterNode(customMap, { x: 0, y: 0 }, 'UP')).toBeNull();
  });
});

describe('Overworld BFS pathfinding', () => {
  it('finds shortest passable path around obstacles and stops adjacent to tapped rival nodes', () => {
    const pathToDoor = findPathToTile(
      OVERWORLD_MAP,
      { x: 10, y: 20 },
      { x: 10, y: 4 }
    );
    expect(pathToDoor.length).toBe(16);
    expect(pathToDoor[pathToDoor.length - 1]).toEqual({ x: 10, y: 4 });

    for (let i = 0; i < pathToDoor.length; i++) {
      expect(isTilePassable(OVERWORLD_MAP, pathToDoor[i])).toBe(true);
      const prev = i === 0 ? { x: 10, y: 20 } : pathToDoor[i - 1];
      const manhattan =
        Math.abs(pathToDoor[i].x - prev.x) + Math.abs(pathToDoor[i].y - prev.y);
      expect(manhattan).toBe(1);
    }

    const pathToBullies = findPathToTile(
      OVERWORLD_MAP,
      { x: 10, y: 20 },
      { x: 3, y: 18 }
    );
    expect(pathToBullies.length).toBeGreaterThan(0);
    const last = pathToBullies[pathToBullies.length - 1];
    expect(Math.abs(last.x - 3) + Math.abs(last.y - 18)).toBe(1);
  });

  it('returns empty path for same tile, already-adjacent node, walls, out-of-bounds, and walled-off rooms', () => {
    expect(
      findPathToTile(OVERWORLD_MAP, { x: 10, y: 20 }, { x: 10, y: 20 })
    ).toEqual([]);
    expect(
      findPathToTile(OVERWORLD_MAP, { x: 10, y: 2 }, { x: 10, y: 1 })
    ).toEqual([]);
    expect(
      findPathToTile(OVERWORLD_MAP, { x: 10, y: 20 }, { x: 0, y: 0 })
    ).toEqual([]);
    expect(
      findPathToTile(OVERWORLD_MAP, { x: 10, y: 20 }, { x: 99, y: 99 })
    ).toEqual([]);

    const sealedMap: OverworldMapDefinition = {
      id: 'sealed',
      name: 'Sealed',
      width: 5,
      height: 5,
      startPosition: { x: 1, y: 1 },
      tiles: [
        ['wall', 'wall', 'wall', 'wall', 'wall'],
        ['wall', 'floor', 'wall', 'floor', 'wall'],
        ['wall', 'wall', 'wall', 'wall', 'wall'],
        ['wall', 'floor', 'floor', 'floor', 'wall'],
        ['wall', 'wall', 'wall', 'wall', 'wall'],
      ],
      areas: [],
      nodes: [
        {
          id: 'trapped',
          encounterId: 'encounter_1',
          areaId: 'a',
          label: 'Trapped',
          icon: '🦺',
          x: 3,
          y: 1,
          isBoss: false,
          repeatable: true,
        },
      ],
    };

    expect(findPathToTile(sealedMap, { x: 1, y: 1 }, { x: 3, y: 3 })).toEqual(
      []
    );
    expect(findPathToTile(sealedMap, { x: 1, y: 1 }, { x: 3, y: 1 })).toEqual(
      []
    );
  });
});

describe('Free-roam overworld run progression & persistence', () => {
  it('allows repeating non-boss encounters for booster packs and preserves position on return', () => {
    let run = createInitialRun();
    run = updateOverworldState(run, {
      ...run.overworld,
      playerPosition: { x: 3, y: 17 },
      playerFacing: 'DOWN',
    });

    run = startEncounterByNodeId(run, 'node_school_bullies');
    expect(run.activeBattle).not.toBeNull();
    expect(run.overworld.activeEncounterNodeId).toBe('node_school_bullies');

    run = enterBoosterDraft(run);
    expect(run.pendingBoosterPack).not.toBeNull();
    expect(run.isRunComplete).toBe(false);
    expect(run.overworld.defeatedNodeIds).toEqual(['node_school_bullies']);
    expect(run.overworld.clearCounts.node_school_bullies).toBe(1);

    run = completeDraftAndReturnToOverworld(run, []);
    expect(run.activeBattle).toBeNull();
    expect(run.pendingBoosterPack).toBeNull();
    expect(run.overworld.playerPosition).toEqual({ x: 3, y: 17 });
    expect(run.overworld.playerFacing).toBe('DOWN');

    run = startEncounterByNodeId(run, 'node_school_bullies');
    run = enterBoosterDraft(run);
    expect(run.pendingBoosterPack).not.toBeNull();
    expect(run.overworld.defeatedNodeIds).toEqual(['node_school_bullies']);
    expect(run.overworld.clearCounts.node_school_bullies).toBe(2);
    expect(getUniqueClearedCount(run.overworld)).toBe(1);
    expect(getTotalClearCount(run.overworld)).toBe(2);
  });

  it('allows challenging and defeating the Principal immediately in free-roam to win the run', () => {
    let run = createInitialRun();
    run = startEncounterByNodeId(run, 'node_administration');
    expect(run.activeBattle).not.toBeNull();
    expect(run.currentEncounterIndex).toBe(3);

    run = enterBoosterDraft(run);
    expect(run.isRunComplete).toBe(true);
    expect(run.pendingBoosterPack).toBeNull();
    expect(run.activeBattle).toBeNull();
    expect(run.overworld.defeatedNodeIds).toEqual(['node_administration']);
  });

  it('hydrates default overworld state and snaps wall-trapped legacy positions to startPosition', () => {
    const modern = createInitialRun();
    const legacyPayload = JSON.parse(serializeRun(modern));
    delete legacyPayload.overworld;

    const restored = deserializeRun(JSON.stringify(legacyPayload));
    expect(restored.overworld).toEqual(createInitialOverworldState());

    const trappedPayload = JSON.parse(serializeRun(modern));
    trappedPayload.overworld.playerPosition = { x: 0, y: 0 };
    const rescued = deserializeRun(JSON.stringify(trappedPayload));
    expect(rescued.overworld.playerPosition).toEqual(OVERWORLD_MAP.startPosition);
  });

  it('rejects unknown node IDs and exits battles cleanly via returnToOverworld', () => {
    const run = createInitialRun();
    expect(() => startEncounterByNodeId(run, 'does_not_exist')).toThrow();

    const active = startEncounterByNodeId(run, 'node_hallway_patrol');
    const exited = returnToOverworld(active);
    expect(exited.activeBattle).toBeNull();
    expect(exited.overworld.activeEncounterNodeId).toBeNull();
  });
});

describe('Overworld UI rendering', () => {
  it('renders OverworldScreen with explore hint when away from rivals and battle CTA when adjacent', () => {
    const initial = createInitialRun();
    const exploreHtml = renderToStaticMarkup(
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

    expect(exploreHtml).toContain('Schoolyard');
    expect(exploreHtml).toContain('0/4 CLEARED');
    expect(exploreHtml).toContain('Hall Patrol');
    expect(exploreHtml).toContain('Math Club');
    expect(exploreHtml).toContain('Bullies');
    expect(exploreHtml).toContain('Principal');
    expect(exploreHtml).toContain('Hold D-Pad');
    expect(exploreHtml.indexOf('ow-action-card')).toBeLessThan(
      exploreHtml.indexOf('ow-dpad')
    );

    const nearBoss = updateOverworldState(initial, {
      ...initial.overworld,
      playerPosition: { x: 10, y: 2 },
      playerFacing: 'UP',
    });
    const bossHtml = renderToStaticMarkup(
      React.createElement(OverworldScreen, {
        run: nearBoss,
        isMuted: true,
        onToggleMute: () => {},
        onOpenSettings: () => {},
        onUpdateOverworld: () => {},
        onStartEncounter: () => {},
        onReturnToTitle: () => {},
      })
    );

    expect(bossHtml).toContain('The Administration');
    expect(bossHtml).toContain('FINAL BOSS');
    expect(bossHtml).toContain('BATTLE PRINCIPAL');
  });

  it('renders campus return copy on PackDraftScreen and VictoryDefeatModal defeat state', () => {
    const draftRun = enterBoosterDraft(
      startEncounterByNodeId(createInitialRun(), 'node_hallway_patrol')
    );
    const packHtml = renderToStaticMarkup(
      React.createElement(PackDraftScreen, {
        squad: draftRun.squad,
        boosterPackIds: draftRun.pendingBoosterPack!,
        rewardSourceName: 'Hallway Patrol',
        onCompleteDraft: () => {},
        onOpenSettings: () => {},
      })
    );
    expect(packHtml).toContain('Reward: Hallway Patrol');

    const defeatHtml = renderToStaticMarkup(
      React.createElement(VictoryDefeatModal, {
        winner: 'ENEMY',
        encounterName: 'Hallway Patrol',
        isFinalStage: false,
        onAdvance: () => {},
        onRetryEncounter: () => {},
        onReturnToOverworld: () => {},
        onRestartRun: () => {},
      })
    );
    expect(defeatHtml).toContain('Return to Campus');
  });

  it('renders TopHUD without stage prefix for regular encounters and with BOSS badge for Administration', () => {
    const regularRun = startEncounterByNodeId(
      createInitialRun(),
      'node_hallway_patrol'
    );
    const regularHtml = renderToStaticMarkup(
      React.createElement(TopHUD, {
        battle: regularRun.activeBattle!,
        encounter: ENCOUNTER_CATALOG[0],
        isMuted: false,
        onToggleMute: () => {},
        onOpenSettings: () => {},
        onOpenLog: () => {},
        onRestart: () => {},
        onReturnToOverworld: () => {},
      })
    );
    expect(regularHtml).toContain('Hallway Patrol');
    expect(regularHtml).not.toContain('Stage 1');
    expect(regularHtml).not.toContain('BOSS');

    const bossRun = startEncounterByNodeId(
      createInitialRun(),
      'node_administration'
    );
    const bossHtml = renderToStaticMarkup(
      React.createElement(TopHUD, {
        battle: bossRun.activeBattle!,
        encounter: ENCOUNTER_CATALOG[3],
        isMuted: false,
        onToggleMute: () => {},
        onOpenSettings: () => {},
        onOpenLog: () => {},
        onRestart: () => {},
      })
    );
    expect(bossHtml).toContain('The Administration');
    expect(bossHtml).toContain('👑 BOSS');
  });

  it('shows card description on non-compact GameCard, omits it on compact GameCard, and uses HP labels consistently', () => {
    const abilityCard = getCardById('strike_vanguard');
    const shieldCard = getCardById('lunch_tray_guard');
    const basicCard = { ...getCardById('quick_jab'), ability: null };

    const fullAbilityHtml = renderToStaticMarkup(
      React.createElement(GameCard, { card: abilityCard, fillHeight: true })
    );
    expect(fullAbilityHtml).toContain('game-card-desc');
    expect(fullAbilityHtml).toContain(abilityCard.ability!.description);

    const fullShieldHtml = renderToStaticMarkup(
      React.createElement(GameCard, { card: shieldCard, fillHeight: true })
    );
    expect(fullShieldHtml).toContain('persistent Shield');

    const fullBasicHtml = renderToStaticMarkup(
      React.createElement(GameCard, { card: basicCard, fillHeight: true })
    );
    expect(fullBasicHtml).toContain(`Deals ${basicCard.baseAtk} damage.`);

    const compactHtml = renderToStaticMarkup(
      React.createElement(GameCard, { card: abilityCard, compact: true })
    );
    expect(compactHtml).not.toContain('game-card-desc');

    const clearedRun = completeDraftAndReturnToOverworld(
      enterBoosterDraft(
        startEncounterByNodeId(createInitialRun(), 'node_hallway_patrol')
      ),
      []
    );
    const clearedMapHtml = renderToStaticMarkup(
      React.createElement(OverworldScreen, {
        run: clearedRun,
        isMuted: false,
        onToggleMute: () => {},
        onOpenSettings: () => {},
        onUpdateOverworld: () => {},
        onStartEncounter: () => {},
        onReturnToTitle: () => {},
      })
    );
    expect(clearedMapHtml).toContain('ow-legend-check');
    expect(clearedMapHtml).toContain('aria-label="Cleared"');

    const titleHtml = renderToStaticMarkup(
      React.createElement(TitleScreen, {
        run: clearedRun,
        hasSavedProgress: true,
        isMuted: false,
        onToggleMute: () => {},
        onOpenSettings: () => {},
        onContinueRun: () => {},
        onStartNewRun: () => {},
      })
    );
    expect(titleHtml).toContain('❤️ 8 HP');
    expect(titleHtml).not.toContain('DEF');

    const winRun = enterBoosterDraft(
      startEncounterByNodeId(clearedRun, 'node_administration')
    );
    const completeHtml = renderToStaticMarkup(
      React.createElement(RunCompleteScreen, {
        run: winRun,
        onStartNewRun: () => {},
      })
    );
    expect(completeHtml).toContain('❤️ 8 HP');
    expect(completeHtml).not.toContain('DEF');
  });
});

describe('Scrolling player-centered overworld camera', () => {
  it('centers the 9x9 viewport on the player, scrolls world coordinates on step, and pads out-of-bounds with wall', () => {
    expect(getCameraOrigin({ x: 10, y: 20 })).toEqual({ x: 6, y: 16 });
    expect(getTileAtOrDefault(OVERWORLD_MAP, { x: -5, y: 30 })).toBe('wall');
    expect(getTileAtOrDefault(OVERWORLD_MAP, { x: 10, y: 20 })).toBe('courtyard');

    const startCells = getVisibleViewportTiles(OVERWORLD_MAP, { x: 10, y: 20 });
    expect(startCells).toHaveLength(
      OVERWORLD_CAMERA_WIDTH * OVERWORLD_CAMERA_HEIGHT
    );

    const centerIndex =
      Math.floor(OVERWORLD_CAMERA_HEIGHT / 2) * OVERWORLD_CAMERA_WIDTH +
      Math.floor(OVERWORLD_CAMERA_WIDTH / 2);
    expect(startCells[centerIndex].isPlayer).toBe(true);
    expect(startCells[centerIndex].viewX).toBe(4);
    expect(startCells[centerIndex].viewY).toBe(4);
    expect(startCells[centerIndex].worldX).toBe(10);
    expect(startCells[centerIndex].worldY).toBe(20);
    expect(startCells.filter((c) => c.isPlayer)).toHaveLength(1);

    const outOfBoundsBottom = startCells.filter((c) => !c.isInBounds);
    expect(outOfBoundsBottom.length).toBeGreaterThan(0);
    for (const cell of outOfBoundsBottom) {
      expect(cell.tileType).toBe('wall');
      expect(cell.node).toBeNull();
    }

    const walkedNorthCells = getVisibleViewportTiles(OVERWORLD_MAP, {
      x: 10,
      y: 19,
    });
    expect(walkedNorthCells[centerIndex].isPlayer).toBe(true);
    expect(walkedNorthCells[centerIndex].worldY).toBe(19);
    expect(walkedNorthCells[0].worldY).toBe(startCells[0].worldY - 1);

    const nearPrincipalCells = getVisibleViewportTiles(OVERWORLD_MAP, {
      x: 10,
      y: 2,
    });
    const principalCell = nearPrincipalCells.find(
      (c) => c.node?.id === 'node_administration'
    );
    expect(principalCell).toBeDefined();
    expect(principalCell!.viewX).toBe(4);
    expect(principalCell!.viewY).toBe(3);

    const farNodes = nearPrincipalCells.filter(
      (c) => c.node && c.node.id !== 'node_administration'
    );
    expect(farNodes).toHaveLength(0);
  });

  it('renders a 9x9 scrolling grid in OverworldScreen with the player centered', () => {
    const run = createInitialRun();
    const html = renderToStaticMarkup(
      React.createElement(OverworldScreen, {
        run,
        isMuted: false,
        onToggleMute: () => {},
        onOpenSettings: () => {},
        onUpdateOverworld: () => {},
        onStartEncounter: () => {},
        onReturnToTitle: () => {},
      })
    );
    expect(html).toContain('repeat(9, 1fr)');
    expect(html).toContain('Player at 10,20');
  });
});

describe('D-pad hold-to-move repeat controller', () => {
  it('moves immediately on press, repeats while held, and stops cleanly on release', () => {
    vi.useFakeTimers();
    try {
      const steps: Array<{ dir: string; isRepeat: boolean }> = [];
      const controller = createDpadHoldController((dir, isRepeat) => {
        steps.push({ dir, isRepeat });
        return true;
      });

      controller.start('UP');
      expect(controller.getActiveDirection()).toBe('UP');
      expect(steps).toEqual([{ dir: 'UP', isRepeat: false }]);

      vi.advanceTimersByTime(DPAD_INITIAL_REPEAT_DELAY_MS - 1);
      expect(steps).toHaveLength(1);

      vi.advanceTimersByTime(1);
      expect(steps).toHaveLength(2);
      expect(steps[1]).toEqual({ dir: 'UP', isRepeat: true });

      vi.advanceTimersByTime(DPAD_REPEAT_INTERVAL_MS * 3);
      expect(steps).toHaveLength(5);

      controller.stop();
      expect(controller.getActiveDirection()).toBeNull();
      vi.advanceTimersByTime(1000);
      expect(steps).toHaveLength(5);
    } finally {
      vi.useRealTimers();
    }
  });

  it('handles quick tap without repeating, direction switching, wall/NPC auto-stop, and redundant stops', () => {
    vi.useFakeTimers();
    try {
      const steps: string[] = [];
      let allowMove = true;
      const controller = createDpadHoldController((dir) => {
        steps.push(dir);
        return allowMove;
      });

      controller.stop();
      expect(controller.getActiveDirection()).toBeNull();

      controller.start('LEFT');
      vi.advanceTimersByTime(50);
      controller.stop();
      vi.advanceTimersByTime(500);
      expect(steps).toEqual(['LEFT']);

      controller.start('UP');
      vi.advanceTimersByTime(DPAD_INITIAL_REPEAT_DELAY_MS);
      controller.start('RIGHT');
      expect(controller.getActiveDirection()).toBe('RIGHT');
      vi.advanceTimersByTime(DPAD_INITIAL_REPEAT_DELAY_MS + DPAD_REPEAT_INTERVAL_MS);
      expect(steps).toEqual(['LEFT', 'UP', 'UP', 'RIGHT', 'RIGHT', 'RIGHT']);

      allowMove = false;
      vi.advanceTimersByTime(DPAD_REPEAT_INTERVAL_MS);
      expect(controller.getActiveDirection()).toBeNull();
      vi.advanceTimersByTime(1000);
      expect(steps).toEqual([
        'LEFT',
        'UP',
        'UP',
        'RIGHT',
        'RIGHT',
        'RIGHT',
        'RIGHT',
      ]);

      controller.start('DOWN');
      expect(controller.getActiveDirection()).toBeNull();
      vi.advanceTimersByTime(500);
      expect(steps).toEqual([
        'LEFT',
        'UP',
        'UP',
        'RIGHT',
        'RIGHT',
        'RIGHT',
        'RIGHT',
        'DOWN',
      ]);
    } finally {
      vi.useRealTimers();
    }
  });
});
