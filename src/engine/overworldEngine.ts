import {
  GridPosition,
  OverworldAreaDefinition,
  OverworldDirection,
  OverworldEncounterNode,
  OverworldMapDefinition,
  OverworldState,
  OverworldTileType,
} from '../models/types';
import { HERO_CATALOG, OVERWORLD_MAP } from '../data/catalogs';

export const DEFAULT_OVERWORLD_LEADER_ID = 'leo';
export const OVERWORLD_CAMERA_WIDTH = 9;
export const OVERWORLD_CAMERA_HEIGHT = 9;

export interface VisibleViewportTile {
  viewX: number;
  viewY: number;
  worldX: number;
  worldY: number;
  tileType: OverworldTileType;
  isInBounds: boolean;
  isPlayer: boolean;
  node: OverworldEncounterNode | null;
}

export function getCameraOrigin(
  playerPosition: GridPosition,
  viewportWidth = OVERWORLD_CAMERA_WIDTH,
  viewportHeight = OVERWORLD_CAMERA_HEIGHT
): GridPosition {
  return {
    x: playerPosition.x - Math.floor(viewportWidth / 2),
    y: playerPosition.y - Math.floor(viewportHeight / 2),
  };
}

export function getTileAtOrDefault(
  map: OverworldMapDefinition,
  pos: GridPosition,
  fallback: OverworldTileType = 'wall'
): OverworldTileType {
  if (!isWithinMapBounds(map, pos)) return fallback;
  return map.tiles[pos.y]?.[pos.x] ?? fallback;
}

export function getVisibleViewportTiles(
  map: OverworldMapDefinition,
  playerPosition: GridPosition,
  viewportWidth = OVERWORLD_CAMERA_WIDTH,
  viewportHeight = OVERWORLD_CAMERA_HEIGHT
): VisibleViewportTile[] {
  const origin = getCameraOrigin(playerPosition, viewportWidth, viewportHeight);
  const cells: VisibleViewportTile[] = [];

  for (let viewY = 0; viewY < viewportHeight; viewY++) {
    for (let viewX = 0; viewX < viewportWidth; viewX++) {
      const worldX = origin.x + viewX;
      const worldY = origin.y + viewY;
      const worldPos: GridPosition = { x: worldX, y: worldY };
      const inBounds = isWithinMapBounds(map, worldPos);
      const tileType = getTileAtOrDefault(map, worldPos, 'wall');
      const node = inBounds ? getNodeAtPosition(map, worldPos) : null;
      const isPlayer =
        worldX === playerPosition.x && worldY === playerPosition.y;

      cells.push({
        viewX,
        viewY,
        worldX,
        worldY,
        tileType,
        isInBounds: inBounds,
        isPlayer,
        node,
      });
    }
  }

  return cells;
}

export function normalizeOverworldLeaderId(kidId?: string | null): string {
  if (kidId && HERO_CATALOG.some((h) => h.id === kidId)) {
    return kidId;
  }
  return DEFAULT_OVERWORLD_LEADER_ID;
}

const SOLID_TILES = new Set<OverworldTileType>([
  'wall',
  'locker',
  'desk',
  'chalkboard',
]);

const DIRECTION_DELTAS: Record<OverworldDirection, GridPosition> = {
  UP: { x: 0, y: -1 },
  DOWN: { x: 0, y: 1 },
  LEFT: { x: -1, y: 0 },
  RIGHT: { x: 1, y: 0 },
};

const ORTHOGONAL_DIRECTIONS: OverworldDirection[] = [
  'UP',
  'RIGHT',
  'DOWN',
  'LEFT',
];

function posKey(pos: GridPosition): string {
  return `${pos.x},${pos.y}`;
}

export function createInitialOverworldState(
  map: OverworldMapDefinition = OVERWORLD_MAP,
  leaderKidId: string = DEFAULT_OVERWORLD_LEADER_ID
): OverworldState {
  return {
    mapId: map.id,
    leaderKidId: normalizeOverworldLeaderId(leaderKidId),
    playerPosition: { ...map.startPosition },
    playerFacing: 'UP',
    defeatedNodeIds: [],
    clearCounts: {},
    activeEncounterNodeId: null,
  };
}

export function isWithinMapBounds(
  map: OverworldMapDefinition,
  pos: GridPosition
): boolean {
  return pos.x >= 0 && pos.y >= 0 && pos.x < map.width && pos.y < map.height;
}

export function getNodeAtPosition(
  map: OverworldMapDefinition,
  pos: GridPosition
): OverworldEncounterNode | null {
  return map.nodes.find((n) => n.x === pos.x && n.y === pos.y) ?? null;
}

export function isTileWalkable(
  map: OverworldMapDefinition,
  pos: GridPosition
): boolean {
  if (!isWithinMapBounds(map, pos)) return false;
  const tile = map.tiles[pos.y]?.[pos.x];
  if (!tile) return false;
  return !SOLID_TILES.has(tile);
}

export function isTilePassable(
  map: OverworldMapDefinition,
  pos: GridPosition
): boolean {
  if (!isTileWalkable(map, pos)) return false;
  return getNodeAtPosition(map, pos) === null;
}

export function getAdjacentPosition(
  pos: GridPosition,
  direction: OverworldDirection
): GridPosition {
  const delta = DIRECTION_DELTAS[direction];
  return { x: pos.x + delta.x, y: pos.y + delta.y };
}

export function getDirectionBetween(
  from: GridPosition,
  to: GridPosition
): OverworldDirection | null {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  if (dx === 0 && dy === 0) return null;
  if (Math.abs(dx) >= Math.abs(dy)) {
    return dx > 0 ? 'RIGHT' : 'LEFT';
  }
  return dy > 0 ? 'DOWN' : 'UP';
}

export function getAdjacentEncounterNode(
  map: OverworldMapDefinition,
  pos: GridPosition,
  facing?: OverworldDirection
): OverworldEncounterNode | null {
  if (facing) {
    const inFront = getNodeAtPosition(map, getAdjacentPosition(pos, facing));
    if (inFront) return inFront;
  }

  for (const dir of ORTHOGONAL_DIRECTIONS) {
    const candidate = getNodeAtPosition(map, getAdjacentPosition(pos, dir));
    if (candidate) return candidate;
  }

  return null;
}

export function getAreaAtPosition(
  map: OverworldMapDefinition,
  pos: GridPosition
): OverworldAreaDefinition | null {
  for (const area of map.areas) {
    const { x, y, width, height } = area.bounds;
    if (pos.x >= x && pos.x < x + width && pos.y >= y && pos.y < y + height) {
      return area;
    }
  }
  return null;
}

export interface OverworldStepResult {
  state: OverworldState;
  moved: boolean;
  bumpedNode: OverworldEncounterNode | null;
}

export function stepOverworldPlayer(
  state: OverworldState,
  direction: OverworldDirection,
  map: OverworldMapDefinition = OVERWORLD_MAP
): OverworldStepResult {
  const nextPos = getAdjacentPosition(state.playerPosition, direction);
  const bumpedNode = getNodeAtPosition(map, nextPos);

  if (bumpedNode || !isTilePassable(map, nextPos)) {
    return {
      state: {
        ...state,
        playerFacing: direction,
      },
      moved: false,
      bumpedNode,
    };
  }

  return {
    state: {
      ...state,
      playerPosition: nextPos,
      playerFacing: direction,
    },
    moved: true,
    bumpedNode: null,
  };
}

export function findPathToTile(
  map: OverworldMapDefinition,
  from: GridPosition,
  target: GridPosition
): GridPosition[] {
  if (!isWithinMapBounds(map, from) || !isWithinMapBounds(map, target)) {
    return [];
  }

  const targetNode = getNodeAtPosition(map, target);
  const goalKeys = new Set<string>();

  if (targetNode) {
    for (const dir of ORTHOGONAL_DIRECTIONS) {
      const adj = getAdjacentPosition(target, dir);
      if (isTilePassable(map, adj)) {
        goalKeys.add(posKey(adj));
      }
    }
  } else {
    if (!isTilePassable(map, target)) {
      return [];
    }
    goalKeys.add(posKey(target));
  }

  if (goalKeys.size === 0) return [];

  const startKey = posKey(from);
  if (goalKeys.has(startKey)) {
    return [];
  }

  const queue: GridPosition[] = [from];
  const visited = new Set<string>([startKey]);
  const parent = new Map<string, GridPosition>();

  let reached: GridPosition | null = null;

  while (queue.length > 0) {
    const current = queue.shift()!;
    for (const dir of ORTHOGONAL_DIRECTIONS) {
      const next = getAdjacentPosition(current, dir);
      const nextKey = posKey(next);
      if (visited.has(nextKey) || !isTilePassable(map, next)) {
        continue;
      }
      visited.add(nextKey);
      parent.set(nextKey, current);

      if (goalKeys.has(nextKey)) {
        reached = next;
        break;
      }
      queue.push(next);
    }
    if (reached) break;
  }

  if (!reached) return [];

  const path: GridPosition[] = [];
  let cursor: GridPosition | undefined = reached;
  while (cursor && posKey(cursor) !== startKey) {
    path.push(cursor);
    cursor = parent.get(posKey(cursor));
  }
  path.reverse();
  return path;
}

export function getUniqueClearedCount(state: OverworldState): number {
  return state.defeatedNodeIds.length;
}

export function getTotalClearCount(state: OverworldState): number {
  return Object.values(state.clearCounts).reduce((sum, count) => sum + count, 0);
}
