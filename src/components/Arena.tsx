import React, { useRef } from 'react';
import { motion } from 'framer-motion';
import { BattleState, BattleSlot } from '../models/types';
import { CombatAnimationState } from '../models/combatFeedback';
import { getCardById, isShieldCard } from '../data/catalogs';
import { canUndoPlayerAction, getEnemyIntentInfo } from '../engine/battleEngine';
import { soundFx } from '../engine/audio';
import { PlayerSquadColumn } from './PlayerSquadColumn';
import { EnemySquadColumn } from './EnemySquadColumn';
import { TargetingVectors } from './TargetingVectors';

interface ArenaProps {
  battle: BattleState;
  selectedPlayerKidId: string | null;
  inspectedEnemyIndex: number | null;
  isAnimating: boolean;
  animationState: CombatAnimationState;
  onSelectPlayerKid: (kidId: string) => void;
  onShieldAlly: (targetPlayerIndex: number) => void;
  onEnemyClick: (enemyIndex: number) => void;
  onInspectCard: (slot: BattleSlot) => void;
  onUndoAction: () => void;
  onEndTurn: () => void;
  onClearSelections: () => void;
}

export const Arena: React.FC<ArenaProps> = ({
  battle,
  selectedPlayerKidId,
  inspectedEnemyIndex,
  isAnimating,
  animationState,
  onSelectPlayerKid,
  onShieldAlly,
  onEnemyClick,
  onInspectCard,
  onUndoAction,
  onEndTurn,
  onClearSelections,
}) => {
  const arenaRef = useRef<HTMLDivElement | null>(null);
  const isPlayerTurn = battle.phase === 'PLAYER_TURN' && !battle.winner;
  const canUndo = !isAnimating && canUndoPlayerAction(battle);
  const undoCount = battle.roundHistory.length;

  const livingPlayers = battle.playerSlots.filter((s) => !s.isKnockedOut);
  const allPlayersActed =
    livingPlayers.length > 0 && livingPlayers.every((s) => s.hasActed);

  const selectedSlot = selectedPlayerKidId
    ? battle.playerSlots.find((s) => s.kidId === selectedPlayerKidId)
    : undefined;
  const isSelectedShieldCard = Boolean(
    selectedSlot && isShieldCard(getCardById(selectedSlot.cardId))
  );

  const inspectedIntent =
    isPlayerTurn && !isAnimating && inspectedEnemyIndex !== null
      ? getEnemyIntentInfo(battle, inspectedEnemyIndex)
      : null;

  const inspectedAttackTargetIndex =
    inspectedIntent?.intentKind === 'ATTACK'
      ? inspectedIntent.effectiveTargetIndex
      : null;
  const inspectedShieldTargetIndex =
    inspectedIntent?.intentKind === 'SHIELD'
      ? inspectedIntent.effectiveTargetIndex
      : null;

  return (
    <motion.main
      className="arena-container"
      ref={arenaRef}
      animate={
        animationState.screenShake
          ? { x: [0, -6, 6, -4, 4, 0], y: [0, 3, -3, 2, 0] }
          : { x: 0, y: 0 }
      }
      transition={{ duration: 0.28, ease: 'easeOut' }}
      onClick={() => {
        if (!isAnimating) {
          onClearSelections();
        }
      }}
    >
      {isPlayerTurn && !isAnimating && inspectedEnemyIndex !== null && (
        <TargetingVectors
          battle={battle}
          inspectedEnemyIndex={inspectedEnemyIndex}
          arenaContainerRef={arenaRef}
        />
      )}

      <PlayerSquadColumn
        battle={battle}
        selectedKidId={selectedPlayerKidId}
        isSelectedShieldCard={isSelectedShieldCard}
        inspectedEnemyTargetIndex={inspectedAttackTargetIndex}
        isPlayerTurn={isPlayerTurn}
        isAnimating={isAnimating}
        animationState={animationState}
        onSelectKid={onSelectPlayerKid}
        onShieldAlly={onShieldAlly}
        onInspectCard={onInspectCard}
        onClearSelections={onClearSelections}
      />

      <div className="center-divider-strip" aria-hidden="true">
        <div className="center-divider-line" />
      </div>

      <EnemySquadColumn
        battle={battle}
        selectedPlayerKidId={selectedPlayerKidId}
        isSelectedShieldCard={isSelectedShieldCard}
        inspectedEnemyIndex={inspectedEnemyIndex}
        inspectedShieldTargetIndex={inspectedShieldTargetIndex}
        isPlayerTurn={isPlayerTurn}
        isAnimating={isAnimating}
        animationState={animationState}
        onEnemyClick={onEnemyClick}
        onInspectCard={onInspectCard}
      />

      <div
        className="arena-action-bar"
        onClick={(e) => e.stopPropagation()}
      >
        {isPlayerTurn ? (
          <>
            <button
              type="button"
              className={`undo-action-button ${canUndo ? 'can-undo' : ''}`}
              disabled={!canUndo}
              onClick={() => {
                if (!canUndo) return;
                onUndoAction();
              }}
              aria-label={
                undoCount > 0
                  ? `Undo last action (${undoCount} available)`
                  : 'Undo last action'
              }
              title={
                canUndo
                  ? `Undo last action (${undoCount} this round) • Ctrl+Z`
                  : 'No actions to undo this round'
              }
            >
              <span>↩ UNDO</span>
              {undoCount > 0 && (
                <span className="undo-count-badge">{undoCount}</span>
              )}
            </button>

            <button
              type="button"
              className={`end-turn-button ${allPlayersActed ? 'all-acted' : ''}`}
              disabled={isAnimating}
              onClick={() => {
                if (isAnimating) return;
                soundFx.playBell();
                onEndTurn();
              }}
              title={
                allPlayersActed
                  ? 'All kids acted — End Turn to start Enemy Turn'
                  : 'End Player Turn early and let enemies act'
              }
            >
              END TURN
            </button>
          </>
        ) : (
          <div className="arena-footer-spacer" aria-hidden="true" />
        )}
      </div>
    </motion.main>
  );
};
