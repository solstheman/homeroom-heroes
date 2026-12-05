import React, { useRef } from 'react';
import { motion } from 'framer-motion';
import { BattleState, BattleSlot } from '../models/types';
import { CombatAnimationState } from '../models/combatFeedback';
import { getCardById, isShieldCard } from '../data/catalogs';
import { getEnemyIntentInfo } from '../engine/battleEngine';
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
  onEndTurn,
  onClearSelections,
}) => {
  const arenaRef = useRef<HTMLDivElement | null>(null);
  const isPlayerTurn = battle.phase === 'PLAYER_TURN' && !battle.winner;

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
        playerSlots={battle.playerSlots}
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
        onEndTurn={onEndTurn}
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
    </motion.main>
  );
};
