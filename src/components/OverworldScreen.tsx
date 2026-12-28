import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  CardDefinition,
  GridPosition,
  OverworldDirection,
  OverworldEncounterNode,
  OverworldMapDefinition,
  OverworldState,
  RunStateJSON,
} from '../models/types';
import {
  getCardById,
  getEncounterById,
  HERO_CATALOG,
  OVERWORLD_MAP,
} from '../data/catalogs';
import {
  findPathToTile,
  getAdjacentEncounterNode,
  getAreaAtPosition,
  getDirectionBetween,
  getNodeAtPosition,
  getUniqueClearedCount,
  getVisibleViewportTiles,
  OVERWORLD_CAMERA_HEIGHT,
  OVERWORLD_CAMERA_WIDTH,
  stepOverworldPlayer,
} from '../engine/overworldEngine';
import {
  createDpadHoldController,
  DpadHoldController,
} from '../engine/dpadRepeat';
import { soundFx } from '../engine/audio';
import { KidAvatar } from './KidAvatar';
import { GameCard } from './GameCard';
import { CardDetailsModal } from './CardDetailsModal';
import {
  OverworldNpcSprite,
  OverworldPlayerSprite,
  OverworldTileSprite,
} from './OverworldSprites';

interface OverworldScreenProps {
  run: RunStateJSON;
  map?: OverworldMapDefinition;
  isMuted: boolean;
  onToggleMute: () => void;
  onOpenSettings: () => void;
  onUpdateOverworld: (overworld: OverworldState) => void;
  onStartEncounter: (nodeId: string) => void;
  onReturnToTitle: () => void;
}

const STEP_INTERVAL_MS = 80;

export const OverworldScreen: React.FC<OverworldScreenProps> = ({
  run,
  map = OVERWORLD_MAP,
  isMuted,
  onToggleMute,
  onOpenSettings,
  onUpdateOverworld,
  onStartEncounter,
  onReturnToTitle,
}) => {
  const [walkQueue, setWalkQueue] = useState<GridPosition[]>([]);
  const [stepFrame, setStepFrame] = useState<0 | 1>(0);
  const [heldDirection, setHeldDirection] = useState<OverworldDirection | null>(
    null
  );
  const [pendingTargetNodeId, setPendingTargetNodeId] = useState<string | null>(
    null
  );
  const [isDeckModalOpen, setIsDeckModalOpen] = useState(false);
  const [activeDeckKidId, setActiveDeckKidId] = useState(
    run.squad[0]?.kidId || 'leo'
  );
  const [inspectedCard, setInspectedCard] = useState<CardDefinition | null>(
    null
  );

  const overworldRef = useRef<OverworldState>(run.overworld);
  overworldRef.current = run.overworld;
  const dpadControllerRef = useRef<DpadHoldController | null>(null);

  const { playerPosition, playerFacing, defeatedNodeIds, clearCounts } =
    run.overworld;

  const currentArea = getAreaAtPosition(map, playerPosition);
  const adjacentNode = getAdjacentEncounterNode(
    map,
    playerPosition,
    playerFacing
  );
  const adjacentEncounter = adjacentNode
    ? getEncounterById(adjacentNode.encounterId)
    : null;
  const clearedCount = getUniqueClearedCount(run.overworld);

  const cancelWalk = useCallback(() => {
    setWalkQueue([]);
    setPendingTargetNodeId(null);
  }, []);

  const handleStep = useCallback(
    (direction: OverworldDirection, isRepeat = false): boolean => {
      cancelWalk();
      const prev = overworldRef.current;
      const result = stepOverworldPlayer(prev, direction, map);
      if (result.moved) {
        overworldRef.current = result.state;
        soundFx.playTap();
        setStepFrame((prevFrame) => (prevFrame === 0 ? 1 : 0));
        onUpdateOverworld(result.state);
        return true;
      }
      if (result.bumpedNode) {
        overworldRef.current = result.state;
        if (!isRepeat) {
          soundFx.playCardSnap();
        }
        if (result.state.playerFacing !== prev.playerFacing) {
          onUpdateOverworld(result.state);
        }
        return false;
      }
      if (result.state.playerFacing !== prev.playerFacing) {
        overworldRef.current = result.state;
        onUpdateOverworld(result.state);
      }
      return false;
    },
    [cancelWalk, map, onUpdateOverworld]
  );

  const handleStepRef = useRef(handleStep);
  handleStepRef.current = handleStep;

  const stopDpadHold = useCallback(() => {
    dpadControllerRef.current?.stop();
    setHeldDirection(null);
  }, []);

  const startDpadHold = useCallback((direction: OverworldDirection) => {
    if (!dpadControllerRef.current) {
      dpadControllerRef.current = createDpadHoldController((dir, isRepeat) => {
        const canContinue = handleStepRef.current(dir, isRepeat);
        if (!canContinue) {
          setHeldDirection(null);
        }
        return canContinue;
      });
    }
    setHeldDirection(direction);
    dpadControllerRef.current.start(direction);
  }, []);

  useEffect(() => {
    const handleGlobalRelease = () => {
      stopDpadHold();
    };
    window.addEventListener('pointerup', handleGlobalRelease);
    window.addEventListener('pointercancel', handleGlobalRelease);
    window.addEventListener('blur', handleGlobalRelease);
    return () => {
      window.removeEventListener('pointerup', handleGlobalRelease);
      window.removeEventListener('pointercancel', handleGlobalRelease);
      window.removeEventListener('blur', handleGlobalRelease);
      dpadControllerRef.current?.stop();
    };
  }, [stopDpadHold]);

  useEffect(() => {
    if (isDeckModalOpen || inspectedCard) {
      stopDpadHold();
    }
  }, [isDeckModalOpen, inspectedCard, stopDpadHold]);

  const handleTileClick = useCallback(
    (x: number, y: number) => {
      const targetPos: GridPosition = { x, y };
      const tappedNode = getNodeAtPosition(map, targetPos);
      const currentPos = overworldRef.current.playerPosition;

      if (tappedNode) {
        const isAdjacent =
          Math.abs(currentPos.x - tappedNode.x) +
            Math.abs(currentPos.y - tappedNode.y) ===
          1;
        const dirToNode = getDirectionBetween(currentPos, targetPos);
        if (isAdjacent) {
          cancelWalk();
          if (dirToNode && overworldRef.current.playerFacing === dirToNode) {
            soundFx.playBell();
            onStartEncounter(tappedNode.id);
            return;
          }
          soundFx.playCardSnap();
          onUpdateOverworld({
            ...overworldRef.current,
            playerFacing: dirToNode ?? overworldRef.current.playerFacing,
          });
          return;
        }
      }

      const path = findPathToTile(map, currentPos, targetPos);
      if (path.length === 0) {
        return;
      }

      soundFx.playTap();
      setWalkQueue(path);
      setPendingTargetNodeId(tappedNode ? tappedNode.id : null);
    },
    [cancelWalk, map, onStartEncounter, onUpdateOverworld]
  );

  useEffect(() => {
    if (walkQueue.length === 0) return;

    const timer = window.setTimeout(() => {
      const [nextTile, ...rest] = walkQueue;
      const current = overworldRef.current;
      const moveDir =
        getDirectionBetween(current.playerPosition, nextTile) ??
        current.playerFacing;

      let finalFacing = moveDir;
      if (rest.length === 0 && pendingTargetNodeId) {
        const targetNode = map.nodes.find((n) => n.id === pendingTargetNodeId);
        if (targetNode) {
          finalFacing =
            getDirectionBetween(nextTile, {
              x: targetNode.x,
              y: targetNode.y,
            }) ?? moveDir;
          soundFx.playCardSnap();
        }
      }

      setStepFrame((prev) => (prev === 0 ? 1 : 0));
      onUpdateOverworld({
        ...current,
        playerPosition: nextTile,
        playerFacing: finalFacing,
      });
      setWalkQueue(rest);
      if (rest.length === 0) {
        setPendingTargetNodeId(null);
      }
    }, STEP_INTERVAL_MS);

    return () => window.clearTimeout(timer);
  }, [walkQueue, pendingTargetNodeId, map, onUpdateOverworld]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (isDeckModalOpen || inspectedCard) return;

      const key = e.key.toLowerCase();
      if (key === 'arrowup' || key === 'w') {
        e.preventDefault();
        handleStep('UP');
      } else if (key === 'arrowdown' || key === 's') {
        e.preventDefault();
        handleStep('DOWN');
      } else if (key === 'arrowleft' || key === 'a') {
        e.preventDefault();
        handleStep('LEFT');
      } else if (key === 'arrowright' || key === 'd') {
        e.preventDefault();
        handleStep('RIGHT');
      } else if ((key === 'enter' || key === ' ') && adjacentNode) {
        e.preventDefault();
        cancelWalk();
        soundFx.playBell();
        onStartEncounter(adjacentNode.id);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    isDeckModalOpen,
    inspectedCard,
    handleStep,
    adjacentNode,
    cancelWalk,
    onStartEncounter,
  ]);

  const walkKeys = new Set(walkQueue.map((p) => `${p.x},${p.y}`));
  const viewportTiles = getVisibleViewportTiles(
    map,
    playerPosition,
    OVERWORLD_CAMERA_WIDTH,
    OVERWORLD_CAMERA_HEIGHT
  );
  const activeDeckMember =
    run.squad.find((m) => m.kidId === activeDeckKidId) || run.squad[0];
  const activeDeckHero = HERO_CATALOG.find(
    (h) => h.id === activeDeckMember?.kidId
  );

  const renderNodeMarker = (node: OverworldEncounterNode) => {
    const clears = clearCounts[node.id] ?? 0;
    const isCleared = defeatedNodeIds.includes(node.id);
    const isFocused = adjacentNode?.id === node.id;

    return (
      <div
        className={`ow-node-sprite ${node.isBoss ? 'is-boss' : ''} ${
          isCleared ? 'is-cleared' : ''
        } ${isFocused ? 'is-focused' : ''}`}
      >
        {isFocused && (
          <span className="ow-alert-bubble" aria-hidden="true">
            !
          </span>
        )}
        <OverworldNpcSprite
          nodeId={node.id}
          label={node.label}
          className="ow-npc-svg"
        />
        {node.isBoss ? (
          <span className="ow-node-tag boss">BOSS</span>
        ) : isCleared ? (
          <span className="ow-node-tag cleared">
            {clears > 1 ? `✓${clears}` : '✓'}
          </span>
        ) : null}
      </div>
    );
  };

  return (
    <div className="overworld-screen">
      <header className="top-hud overworld-hud">
        <div className="hud-primary-row">
          <div className="hud-encounter-info">
            <span className="hud-stage-badge">🗺️ CAMPUS</span>
            <span className="hud-encounter-title">
              {currentArea ? currentArea.name : map.name}
            </span>
          </div>

          <div className="hud-controls">
            <button
              type="button"
              className="hud-btn"
              onClick={() => {
                soundFx.playTap();
                cancelWalk();
                setIsDeckModalOpen(true);
              }}
              title="View Squad Decks"
              aria-label="View Squad Decks"
            >
              🃏
            </button>
            <button
              type="button"
              className={`hud-btn ${!isMuted ? 'active' : ''}`}
              onClick={onToggleMute}
              title={isMuted ? 'Sound Off (Tap to Unmute)' : 'Sound On'}
              aria-label="Toggle Sound"
            >
              {isMuted ? '🔇' : '🔊'}
            </button>
            <button
              type="button"
              className="hud-btn"
              onClick={() => {
                soundFx.playTap();
                cancelWalk();
                onOpenSettings();
              }}
              title="Settings"
              aria-label="Open Settings"
            >
              ⚙️
            </button>
            <button
              type="button"
              className="hud-btn"
              onClick={() => {
                soundFx.playTap();
                cancelWalk();
                onReturnToTitle();
              }}
              title="Title Screen"
              aria-label="Return to Title Screen"
            >
              🏠
            </button>
          </div>
        </div>

        <div className="hud-status-row">
          <div className="hud-round-pill">
            <span>🏆</span>
            <span>
              {clearedCount}/{map.nodes.length} CLEARED
            </span>
          </div>
          <div className="ow-zone-sub">
            {currentArea ? currentArea.subtitle : 'Free Roam'}
          </div>
        </div>
      </header>

      <div className="overworld-map-stage">
        <div
          className="overworld-grid"
          style={{
            gridTemplateColumns: `repeat(${OVERWORLD_CAMERA_WIDTH}, 1fr)`,
            gridTemplateRows: `repeat(${OVERWORLD_CAMERA_HEIGHT}, 1fr)`,
          }}
          role="grid"
          aria-label={`${map.name} overworld map`}
        >
          {viewportTiles.map((cell) => {
            const isPathStep =
              cell.isInBounds && walkKeys.has(`${cell.worldX},${cell.worldY}`);
            const tileLabel = cell.node
              ? `${cell.node.label} encounter at ${cell.worldX},${cell.worldY}`
              : cell.isPlayer
                ? `Player at ${cell.worldX},${cell.worldY}`
                : `${cell.tileType} tile at ${cell.worldX},${cell.worldY}`;

            return (
              <button
                key={`${cell.viewX}-${cell.viewY}`}
                type="button"
                className={`ow-tile tile-${cell.tileType} ${
                  cell.node ? 'has-node' : ''
                } ${cell.isPlayer ? 'has-player' : ''} ${
                  isPathStep ? 'is-path-step' : ''
                }`}
                onClick={() => {
                  if (cell.isInBounds) {
                    handleTileClick(cell.worldX, cell.worldY);
                  }
                }}
                aria-label={tileLabel}
                title={
                  cell.node
                    ? `${cell.node.label} (Tap to walk & battle)`
                    : undefined
                }
              >
                <OverworldTileSprite tileType={cell.tileType} />

                {isPathStep && !cell.isPlayer && !cell.node && (
                  <span className="ow-path-dot" aria-hidden="true" />
                )}

                {cell.node && renderNodeMarker(cell.node)}

                {cell.isPlayer && (
                  <div className="ow-player-marker">
                    <OverworldPlayerSprite
                      kidId={run.overworld.leaderKidId}
                      facing={playerFacing}
                      stepFrame={stepFrame}
                      className="ow-player-svg"
                    />
                  </div>
                )}
              </button>
            );
          })}
        </div>

        <div className="ow-legend-strip">
          {map.nodes.map((node) => {
            const isCleared = defeatedNodeIds.includes(node.id);
            const isFocused = adjacentNode?.id === node.id;
            return (
              <button
                key={node.id}
                type="button"
                className={`ow-legend-chip ${node.isBoss ? 'is-boss' : ''} ${
                  isCleared ? 'is-cleared' : ''
                } ${isFocused ? 'is-focused' : ''}`}
                onClick={() => handleTileClick(node.x, node.y)}
              >
                <OverworldNpcSprite
                  nodeId={node.id}
                  className="ow-legend-sprite"
                />
                <span className="ow-legend-label">{node.label}</span>
                {isCleared && (
                  <span className="ow-legend-check" aria-label="Cleared">
                    ✓
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      <footer className="overworld-controls-dock">
        <div className="ow-action-card">
          {adjacentNode && adjacentEncounter ? (
            <>
              <div className="ow-action-header">
                <div className="ow-action-sprite-frame">
                  <OverworldNpcSprite
                    nodeId={adjacentNode.id}
                    label={adjacentEncounter.name}
                    className="ow-action-sprite"
                  />
                </div>
                <div className="ow-action-meta">
                  <div className="ow-action-title">
                    {adjacentEncounter.name}
                  </div>
                  <div className="ow-action-sub">
                    {adjacentEncounter.subtitle}
                  </div>
                </div>
              </div>

              <div className="ow-action-tags">
                {adjacentNode.isBoss ? (
                  <span className="ow-reward-pill boss">
                    👑 FINAL BOSS • WIN RUN
                  </span>
                ) : (
                  <span className="ow-reward-pill">
                    🎒 BOOSTER PACK
                    {(clearCounts[adjacentNode.id] ?? 0) > 0
                      ? ` • ✓×${clearCounts[adjacentNode.id]}`
                      : ''}
                  </span>
                )}
              </div>

              <button
                type="button"
                className={`ow-battle-btn ${
                  adjacentNode.isBoss ? 'is-boss' : ''
                }`}
                onClick={() => {
                  stopDpadHold();
                  cancelWalk();
                  soundFx.playBell();
                  onStartEncounter(adjacentNode.id);
                }}
              >
                ⚔️ BATTLE {adjacentNode.label.toUpperCase()}
              </button>
            </>
          ) : (
            <>
              <div className="ow-action-header">
                <span className="ow-action-icon">🧭</span>
                <div className="ow-action-meta">
                  <div className="ow-action-title">
                    {currentArea ? currentArea.name : map.name}
                  </div>
                  <div className="ow-action-sub">
                    {currentArea ? currentArea.subtitle : 'Explore campus'}
                  </div>
                </div>
              </div>

              <p className="ow-explore-hint">
                Hold D-Pad or tap any tile or rival to walk. Challenge rivals in
                any order—beat the Principal to win!
              </p>
            </>
          )}
        </div>

        <div className="ow-dpad" role="group" aria-label="Directional pad">
          <div className="ow-dpad-spacer" />
          <button
            type="button"
            className={`ow-dpad-btn ${heldDirection === 'UP' ? 'is-pressed' : ''}`}
            onPointerDown={(e) => {
              if (e.pointerType === 'mouse' && e.button !== 0) return;
              e.preventDefault();
              startDpadHold('UP');
            }}
            onPointerUp={stopDpadHold}
            onPointerLeave={stopDpadHold}
            onPointerCancel={stopDpadHold}
            onContextMenu={(e) => e.preventDefault()}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                handleStep('UP');
              }
            }}
            aria-label="Move Up"
          >
            ▲
          </button>
          <div className="ow-dpad-spacer" />

          <button
            type="button"
            className={`ow-dpad-btn ${heldDirection === 'LEFT' ? 'is-pressed' : ''}`}
            onPointerDown={(e) => {
              if (e.pointerType === 'mouse' && e.button !== 0) return;
              e.preventDefault();
              startDpadHold('LEFT');
            }}
            onPointerUp={stopDpadHold}
            onPointerLeave={stopDpadHold}
            onPointerCancel={stopDpadHold}
            onContextMenu={(e) => e.preventDefault()}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                handleStep('LEFT');
              }
            }}
            aria-label="Move Left"
          >
            ◀
          </button>
          <button
            type="button"
            className={`ow-dpad-center ${adjacentNode ? 'can-battle' : ''}`}
            onClick={() => {
              if (adjacentNode) {
                stopDpadHold();
                cancelWalk();
                soundFx.playBell();
                onStartEncounter(adjacentNode.id);
              }
            }}
            disabled={!adjacentNode}
            aria-label={
              adjacentNode
                ? `Challenge ${adjacentEncounter?.name ?? adjacentNode.label}`
                : 'D-pad center'
            }
          >
            {adjacentNode ? '⚔️' : '●'}
          </button>
          <button
            type="button"
            className={`ow-dpad-btn ${heldDirection === 'RIGHT' ? 'is-pressed' : ''}`}
            onPointerDown={(e) => {
              if (e.pointerType === 'mouse' && e.button !== 0) return;
              e.preventDefault();
              startDpadHold('RIGHT');
            }}
            onPointerUp={stopDpadHold}
            onPointerLeave={stopDpadHold}
            onPointerCancel={stopDpadHold}
            onContextMenu={(e) => e.preventDefault()}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                handleStep('RIGHT');
              }
            }}
            aria-label="Move Right"
          >
            ▶
          </button>

          <div className="ow-dpad-spacer" />
          <button
            type="button"
            className={`ow-dpad-btn ${heldDirection === 'DOWN' ? 'is-pressed' : ''}`}
            onPointerDown={(e) => {
              if (e.pointerType === 'mouse' && e.button !== 0) return;
              e.preventDefault();
              startDpadHold('DOWN');
            }}
            onPointerUp={stopDpadHold}
            onPointerLeave={stopDpadHold}
            onPointerCancel={stopDpadHold}
            onContextMenu={(e) => e.preventDefault()}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                handleStep('DOWN');
              }
            }}
            aria-label="Move Down"
          >
            ▼
          </button>
          <div className="ow-dpad-spacer" />
        </div>
      </footer>

      {isDeckModalOpen && activeDeckMember && (
        <div
          className="modal-overlay"
          onClick={() => setIsDeckModalOpen(false)}
          role="dialog"
          aria-modal="true"
          aria-label="Squad Decks"
        >
          <div
            className="card-inspector-sheet ow-deck-sheet"
            onClick={(e) => e.stopPropagation()}
            style={{
              borderTop: `4px solid ${activeDeckHero?.color || '#3b82f6'}`,
            }}
          >
            <div className="inspector-header">
              <div className="inspector-title-group">
                <KidAvatar
                  kidId={activeDeckMember.kidId}
                  name={activeDeckMember.name}
                  color={activeDeckHero?.color || '#3b82f6'}
                  className="inspector-avatar"
                />
                <div>
                  <div className="inspector-kid-name">Squad Decks</div>
                  <div className="inspector-kid-sub">
                    {activeDeckMember.name} • ❤️{' '}
                    {activeDeckHero?.baseDef ?? activeDeckMember.baseDef ?? 8}{' '}
                    HP
                  </div>
                </div>
              </div>
              <button
                type="button"
                className="inspector-close-btn"
                onClick={() => {
                  soundFx.playTap();
                  setIsDeckModalOpen(false);
                }}
                aria-label="Close Squad Decks"
              >
                ✕
              </button>
            </div>

            <div className="draft-kid-tabs">
              {run.squad.map((member) => {
                const hero = HERO_CATALOG.find((h) => h.id === member.kidId);
                const isActive = member.kidId === activeDeckMember.kidId;
                return (
                  <button
                    key={member.kidId}
                    type="button"
                    className={`draft-kid-tab ${isActive ? 'active' : ''}`}
                    style={{
                      borderBottomColor: isActive
                        ? hero?.color || '#f59e0b'
                        : 'transparent',
                    }}
                    onClick={() => {
                      soundFx.playTap();
                      setActiveDeckKidId(member.kidId);
                    }}
                  >
                    <span
                      className="draft-tab-dot"
                      style={{ backgroundColor: hero?.color || '#3b82f6' }}
                    />
                    <span>{member.name}</span>
                  </button>
                );
              })}
            </div>

            <div className="ow-deck-grid-wrap">
              <div className="draft-cards-grid">
                {activeDeckMember.deck.map((cardId, idx) => {
                  const card = getCardById(cardId);
                  return (
                    <GameCard
                      key={`${cardId}-${idx}`}
                      card={card}
                      compact
                      fillHeight
                      onClick={() => {
                        soundFx.playCardSnap();
                        setInspectedCard(card);
                      }}
                      onInspect={(c) => setInspectedCard(c)}
                    />
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}

      {inspectedCard && (
        <CardDetailsModal
          card={inspectedCard}
          onClose={() => setInspectedCard(null)}
        />
      )}
    </div>
  );
};
