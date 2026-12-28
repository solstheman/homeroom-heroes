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

const TEST_CAMPUS_MAP: OverworldMapDefinition = {
  id: 'test_campus',
  name: 'Test Campus',
  width: 7,
  height: 7,
  startPosition: { x: 3, y: 5 },
  tiles: [
    ['wall', 'wall', 'wall', 'wall', 'wall', 'wall', 'wall'],
    ['wall', 'floor', 'desk', 'carpet', 'floor', 'floor', 'wall'],
    ['wall', 'floor', 'wall', 'door', 'wall', 'locker', 'wall'],
    ['wall', 'hallway', 'hallway', 'hallway', 'hallway', 'hallway', 'wall'],
    ['wall', 'chalkboard', 'floor', 'hallway', 'floor', 'floor', 'wall'],
    ['wall', 'courtyard', 'courtyard', 'courtyard', 'courtyard', 'grass', 'wall'],
    ['wall', 'wall', 'wall', 'wall', 'wall', 'wall', 'wall'],
  ],
  areas: [
    {
      id: 'office',
      name: 'Main Office',
      bounds: { x: 1, y: 1, width: 5, height: 1 },
    },
    {
      id: 'hallway',
      name: 'Main Hallway',
      bounds: { x: 1, y: 3, width: 5, height: 1 },
    },
    {
      id: 'yard',
      name: 'Schoolyard',
      bounds: { x: 1, y: 5, width: 5, height: 1 },
    },
  ],
  nodes: [
    {
      id: 'node_boss',
      encounterId: 'encounter_4',
      areaId: 'office',
      label: 'Principal',
      icon: '👑',
      x: 3,
      y: 1,
      isBoss: true,
      repeatable: false,
    },
    {
      id: 'node_rival',
      encounterId: 'encounter_1',
      areaId: 'hallway',
      label: 'Hall Patrol',
      icon: '🦺',
      x: 5,
      y: 3,
      isBoss: false,
      repeatable: true,
    },
  ],
};

describe('Overworld map data integrity', () => {
  it('defines a valid grid with passable start position and reachable encounter nodes', () => {
    expect(OVERWORLD_MAP.tiles).toHaveLength(OVERWORLD_MAP.height);
    for (const row of OVERWORLD_MAP.tiles) {
      expect(row).toHaveLength(OVERWORLD_MAP.width);
    }

    expect(isTilePassable(OVERWORLD_MAP, OVERWORLD_MAP.startPosition)).toBe(true);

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
      const dist = Math.abs(arrival.x - node.x) + Math.abs(arrival.y - node.y);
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
    const initial = createInitialOverworldState(TEST_CAMPUS_MAP);
    expect(initial.playerPosition).toEqual({ x: 3, y: 5 });
    expect(initial.playerFacing).toBe('UP');

    const up = stepOverworldPlayer(initial, 'UP', TEST_CAMPUS_MAP);
    expect(up.moved).toBe(true);
    expect(up.bumpedNode).toBeNull();
    expect(up.state.playerPosition).toEqual({ x: 3, y: 4 });
    expect(up.state.playerFacing).toBe('UP');

    const left = stepOverworldPlayer(up.state, 'LEFT', TEST_CAMPUS_MAP);
    expect(left.moved).toBe(true);
    expect(left.state.playerPosition).toEqual({ x: 2, y: 4 });
    expect(left.state.playerFacing).toBe('LEFT');

    const hitChalkboard = stepOverworldPlayer(left.state, 'LEFT', TEST_CAMPUS_MAP);
    expect(hitChalkboard.moved).toBe(false);
    expect(hitChalkboard.bumpedNode).toBeNull();
    expect(hitChalkboard.state.playerPosition).toEqual({ x: 2, y: 4 });

    const right = stepOverworldPlayer(left.state, 'RIGHT', TEST_CAMPUS_MAP);
    expect(right.moved).toBe(true);
    expect(right.state.playerPosition).toEqual({ x: 3, y: 4 });
    expect(right.state.playerFacing).toBe('RIGHT');

    const down = stepOverworldPlayer(right.state, 'DOWN', TEST_CAMPUS_MAP);
    expect(down.moved).toBe(true);
    expect(down.state.playerPosition).toEqual({ x: 3, y: 5 });
    expect(down.state.playerFacing).toBe('DOWN');

    const hitWall = stepOverworldPlayer(down.state, 'DOWN', TEST_CAMPUS_MAP);
    expect(hitWall.moved).toBe(false);
    expect(hitWall.bumpedNode).toBeNull();
    expect(hitWall.state.playerPosition).toEqual({ x: 3, y: 5 });

    const belowBoss = {
      ...initial,
      playerPosition: { x: 3, y: 2 },
      playerFacing: 'DOWN' as const,
    };
    const bumpBoss = stepOverworldPlayer(belowBoss, 'UP', TEST_CAMPUS_MAP);
    expect(bumpBoss.moved).toBe(false);
    expect(bumpBoss.bumpedNode?.id).toBe('node_boss');
    expect(bumpBoss.state.playerPosition).toEqual({ x: 3, y: 2 });
    expect(bumpBoss.state.playerFacing).toBe('UP');
  });

  it('handles bounds, solid furniture tiles, direction helpers, and area lookup', () => {
    expect(isWithinMapBounds(TEST_CAMPUS_MAP, { x: -1, y: 0 })).toBe(false);
    expect(isWithinMapBounds(TEST_CAMPUS_MAP, { x: 0, y: 7 })).toBe(false);
    expect(isTileWalkable(TEST_CAMPUS_MAP, { x: -1, y: 0 })).toBe(false);

    expect(isTileWalkable(TEST_CAMPUS_MAP, { x: 2, y: 1 })).toBe(false);
    expect(isTileWalkable(TEST_CAMPUS_MAP, { x: 5, y: 2 })).toBe(false);
    expect(isTileWalkable(TEST_CAMPUS_MAP, { x: 1, y: 4 })).toBe(false);

    expect(isTilePassable(TEST_CAMPUS_MAP, { x: 3, y: 1 })).toBe(false);
    expect(getNodeAtPosition(TEST_CAMPUS_MAP, { x: 3, y: 1 })?.id).toBe('node_boss');

    expect(getDirectionBetween({ x: 2, y: 2 }, { x: 2, y: 2 })).toBeNull();
    expect(getDirectionBetween({ x: 2, y: 2 }, { x: 3, y: 2 })).toBe('RIGHT');
    expect(getDirectionBetween({ x: 2, y: 2 }, { x: 1, y: 2 })).toBe('LEFT');
    expect(getDirectionBetween({ x: 2, y: 2 }, { x: 2, y: 1 })).toBe('UP');
    expect(getDirectionBetween({ x: 2, y: 2 }, { x: 2, y: 3 })).toBe('DOWN');

    expect(getAdjacentPosition({ x: 5, y: 5 }, 'UP')).toEqual({ x: 5, y: 4 });
    expect(getAreaAtPosition(TEST_CAMPUS_MAP, { x: 3, y: 1 })?.id).toBe('office');
    expect(getAreaAtPosition(TEST_CAMPUS_MAP, { x: 2, y: 3 })?.id).toBe('hallway');
    expect(getAreaAtPosition(TEST_CAMPUS_MAP, { x: 3, y: 5 })?.id).toBe('yard');
    expect(getAreaAtPosition(TEST_CAMPUS_MAP, { x: 0, y: 0 })).toBeNull();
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

    expect(getAdjacentEncounterNode(customMap, { x: 2, y: 2 }, 'RIGHT')?.id).toBe(
      'east_node'
    );
    expect(getAdjacentEncounterNode(customMap, { x: 2, y: 2 }, 'UP')?.id).toBe(
      'north_node'
    );
    expect(getAdjacentEncounterNode(customMap, { x: 2, y: 2 }, 'DOWN')?.id).toBe(
      'north_node'
    );
    expect(getAdjacentEncounterNode(customMap, { x: 0, y: 0 }, 'UP')).toBeNull();
  });
});

describe('Overworld BFS pathfinding', () => {
  it('finds shortest passable path around obstacles and stops adjacent to tapped rival nodes', () => {
    const pathToDoor = findPathToTile(
      TEST_CAMPUS_MAP,
      { x: 1, y: 5 },
      { x: 3, y: 2 }
    );
    expect(pathToDoor.length).toBe(5);
    expect(pathToDoor[pathToDoor.length - 1]).toEqual({ x: 3, y: 2 });

    for (let i = 0; i < pathToDoor.length; i++) {
      expect(isTilePassable(TEST_CAMPUS_MAP, pathToDoor[i])).toBe(true);
      const prev = i === 0 ? { x: 1, y: 5 } : pathToDoor[i - 1];
      const manhattan =
        Math.abs(pathToDoor[i].x - prev.x) + Math.abs(pathToDoor[i].y - prev.y);
      expect(manhattan).toBe(1);
    }

    const pathToRival = findPathToTile(
      TEST_CAMPUS_MAP,
      { x: 3, y: 5 },
      { x: 5, y: 3 }
    );
    expect(pathToRival.length).toBeGreaterThan(0);
    const last = pathToRival[pathToRival.length - 1];
    expect(Math.abs(last.x - 5) + Math.abs(last.y - 3)).toBe(1);
  });

  it('returns empty path for same tile, already-adjacent node, walls, out-of-bounds, and walled-off rooms', () => {
    expect(findPathToTile(TEST_CAMPUS_MAP, { x: 3, y: 5 }, { x: 3, y: 5 })).toEqual([]);
    expect(findPathToTile(TEST_CAMPUS_MAP, { x: 3, y: 2 }, { x: 3, y: 1 })).toEqual([]);
    expect(findPathToTile(TEST_CAMPUS_MAP, { x: 3, y: 5 }, { x: 0, y: 0 })).toEqual([]);
    expect(findPathToTile(TEST_CAMPUS_MAP, { x: 3, y: 5 }, { x: 99, y: 99 })).toEqual([]);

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

    expect(findPathToTile(sealedMap, { x: 1, y: 1 }, { x: 3, y: 3 })).toEqual([]);
    expect(findPathToTile(sealedMap, { x: 1, y: 1 }, { x: 3, y: 1 })).toEqual([]);
  });
});

describe('Free-roam overworld run progression & persistence', () => {
  it('allows repeating non-boss encounters for booster packs and preserves position on return', () => {
    let run = createInitialRun();
    const stepped = stepOverworldPlayer(run.overworld, 'UP');
    const savedPosition = stepped.state.playerPosition;
    run = updateOverworldState(run, {
      ...stepped.state,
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
    expect(run.overworld.playerPosition).toEqual(savedPosition);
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

describe('Scrolling player-centered overworld camera', () => {
  it('centers the 9x9 viewport on the player, scrolls world coordinates on step, and pads out-of-bounds with wall', () => {
    expect(getCameraOrigin({ x: 3, y: 5 })).toEqual({ x: -1, y: 1 });
    expect(getTileAtOrDefault(TEST_CAMPUS_MAP, { x: -5, y: 30 })).toBe('wall');
    expect(getTileAtOrDefault(TEST_CAMPUS_MAP, { x: 3, y: 5 })).toBe('courtyard');

    const startCells = getVisibleViewportTiles(TEST_CAMPUS_MAP, { x: 3, y: 5 });
    expect(startCells).toHaveLength(
      OVERWORLD_CAMERA_WIDTH * OVERWORLD_CAMERA_HEIGHT
    );

    const centerIndex =
      Math.floor(OVERWORLD_CAMERA_HEIGHT / 2) * OVERWORLD_CAMERA_WIDTH +
      Math.floor(OVERWORLD_CAMERA_WIDTH / 2);
    expect(startCells[centerIndex].isPlayer).toBe(true);
    expect(startCells[centerIndex].viewX).toBe(4);
    expect(startCells[centerIndex].viewY).toBe(4);
    expect(startCells[centerIndex].worldX).toBe(3);
    expect(startCells[centerIndex].worldY).toBe(5);
    expect(startCells.filter((c) => c.isPlayer)).toHaveLength(1);

    const outOfBounds = startCells.filter((c) => !c.isInBounds);
    expect(outOfBounds.length).toBeGreaterThan(0);
    for (const cell of outOfBounds) {
      expect(cell.tileType).toBe('wall');
      expect(cell.node).toBeNull();
    }

    const walkedNorthCells = getVisibleViewportTiles(TEST_CAMPUS_MAP, { x: 3, y: 4 });
    expect(walkedNorthCells[centerIndex].isPlayer).toBe(true);
    expect(walkedNorthCells[centerIndex].worldY).toBe(4);
    expect(walkedNorthCells[0].worldY).toBe(startCells[0].worldY - 1);

    const nearBossCells = getVisibleViewportTiles(TEST_CAMPUS_MAP, { x: 3, y: 2 });
    const bossCell = nearBossCells.find((c) => c.node?.id === 'node_boss');
    expect(bossCell).toBeDefined();
    expect(bossCell!.viewX).toBe(4);
    expect(bossCell!.viewY).toBe(3);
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
