import React from 'react';
import { motion } from 'framer-motion';
import { BattleSlot } from '../models/types';
import {
  CombatAnimationState,
  getSlotMotionAnimate,
  getSlotMotionTransition,
} from '../models/combatFeedback';
import { getCardById, HERO_CATALOG, isShieldCard } from '../data/catalogs';
import { soundFx } from '../engine/audio';
import { useLongPress } from '../hooks/useLongPress';
import { SlotCombatEffects } from './SlotCombatEffects';
import { KidAvatar } from './KidAvatar';

interface PlayerSlotCardProps {
  slot: BattleSlot;
  index: number;
  isSelected: boolean;
  isShieldTargetable: boolean;
  isEnemyTarget: boolean;
  isPlayerTurn: boolean;
  isAnimating: boolean;
  animationState: CombatAnimationState;
  onSelectKid: (kidId: string) => void;
  onShieldAlly: (targetPlayerIndex: number) => void;
  onInspectCard: (slot: BattleSlot) => void;
  onClearSelections: () => void;
}

const PlayerSlotCard: React.FC<PlayerSlotCardProps> = ({
  slot,
  index,
  isSelected,
  isShieldTargetable,
  isEnemyTarget,
  isPlayerTurn,
  isAnimating,
  animationState,
  onSelectKid,
  onShieldAlly,
  onInspectCard,
  onClearSelections,
}) => {
  const card = getCardById(slot.cardId);
  const shieldCard = isShieldCard(card);
  const heroMeta = HERO_CATALOG.find((h) => h.id === slot.kidId);
  const avatarBg = heroMeta?.color || '#3b82f6';
  const isBuffed = !shieldCard && slot.currentAtk > card.baseAtk;
  const isDebuffed = !shieldCard && slot.currentAtk < card.baseAtk;
  const canAct = isPlayerTurn && !isAnimating && !slot.isKnockedOut && !slot.hasActed;

  const isLunging =
    animationState.lungingActor?.side === 'PLAYER' &&
    animationState.lungingActor.index === index;
  const isHit =
    animationState.hitTarget?.side === 'PLAYER' &&
    animationState.hitTarget.index === index;
  const cardCallouts = animationState.floatingCallouts.filter(
    (c) => c.side === 'PLAYER' && c.index === index
  );

  const longPressHandlers = useLongPress({
    onLongPress: () => {
      if (isAnimating) return;
      soundFx.playCardSnap();
      onInspectCard(slot);
    },
    onClick: () => {
      if (isAnimating) return;
      if (!isPlayerTurn || slot.isKnockedOut) {
        onClearSelections();
        return;
      }
      if (isShieldTargetable) {
        onShieldAlly(index);
        return;
      }
      if (slot.hasActed) {
        soundFx.playTap();
        onClearSelections();
        return;
      }
      soundFx.playCardSnap();
      onSelectKid(slot.kidId);
    },
  });

  return (
    <motion.div
      id={`player-slot-${index}`}
      className={`slot-card ${slot.isKnockedOut ? 'knocked-out' : ''} ${
        slot.hasActed && !slot.isKnockedOut && !isShieldTargetable ? 'acted-card' : ''
      } ${isSelected ? 'selected-attacker' : ''} ${
        isShieldTargetable ? 'shieldable-ally' : ''
      } ${isEnemyTarget && !slot.isKnockedOut ? 'enemy-intent-target' : ''} ${
        slot.hasTaunt ? 'has-taunt' : ''
      } ${isLunging ? 'lunging-card' : ''}`}
      style={
        !isSelected && !isShieldTargetable && isEnemyTarget && !slot.isKnockedOut
          ? {
              borderColor: avatarBg,
              boxShadow: `0 0 0 1px ${avatarBg}, 0 4px 14px ${avatarBg}59`,
            }
          : undefined
      }
      animate={getSlotMotionAnimate(isLunging, isHit, true)}
      transition={getSlotMotionTransition(isHit)}
      {...longPressHandlers}
      title={
        isShieldTargetable
          ? 'Tap to shield teammate • Long-press for details'
          : 'Tap to select • Long-press for details'
      }
    >
      <SlotCombatEffects
        isHit={isHit}
        isKnockedOut={slot.isKnockedOut}
        callouts={cardCallouts}
      />

      {slot.hasTaunt && !slot.isKnockedOut && (
        <span className="taunt-pill">TAUNT</span>
      )}

      <div className="slot-header">
        <KidAvatar
          kidId={slot.kidId}
          name={slot.name}
          color={avatarBg}
          variant="profile"
        />

        <div className="slot-kid-meta">
          <div className="slot-kid-name">{slot.name}</div>
          <div className="slot-card-name">{card.name}</div>
        </div>
      </div>

      <div className="slot-stats-row">
        {shieldCard ? (
          <div
            className="stat-shield"
            title={`Grants +${card.shield} Round Shield to target teammate`}
          >
            <span>🔰</span>
            <span>+{card.shield}</span>
          </div>
        ) : (
          <div
            className={`stat-atk ${isBuffed ? 'is-buffed' : ''} ${
              isDebuffed ? 'is-debuffed' : ''
            }`}
          >
            <span>⚔️</span>
            <span>{slot.currentAtk}</span>
          </div>
        )}

        <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
          {slot.shieldTokens > 0 && !slot.isKnockedOut && (
            <div className="stat-shield" title={`Round Shield: ${slot.shieldTokens}`}>
              <span>🔰</span>
              <span>{slot.shieldTokens}</span>
            </div>
          )}
          <div className="stat-def">
            <span>🛡️</span>
            <span>
              {slot.damageTokens}/{slot.baseDef}
            </span>
          </div>
        </div>
      </div>

      <div
        className="damage-pip-bar"
        title={`Damage: ${slot.damageTokens}/${slot.baseDef}`}
      >
        {Array.from({ length: slot.baseDef }).map((_, pIdx) => (
          <div
            key={pIdx}
            className={`pip ${pIdx < slot.damageTokens ? 'filled' : 'empty'}`}
          />
        ))}
      </div>

      {!slot.isKnockedOut && (
        <div className="slot-footer-row">
          {isShieldTargetable ? (
            <span className="status-pill shield-prompt">🔰 SHIELD</span>
          ) : slot.hasActed ? (
            <span className="status-pill acted">✓ ACTED #{slot.order}</span>
          ) : isSelected && shieldCard ? (
            <>
              <span className="status-pill selected">PICK ALLY</span>
              <button
                type="button"
                className="status-pill self-shield-btn"
                onPointerDown={(e) => e.stopPropagation()}
                onClick={(e) => {
                  e.stopPropagation();
                  onShieldAlly(index);
                }}
              >
                🔰 SELF
              </button>
            </>
          ) : isSelected ? (
            <span className="status-pill selected">PICK TARGET →</span>
          ) : canAct ? (
            <span className="status-pill ready">READY</span>
          ) : (
            <span className="status-pill idle">WAITING</span>
          )}
        </div>
      )}
    </motion.div>
  );
};

interface PlayerSquadColumnProps {
  playerSlots: BattleSlot[];
  selectedKidId: string | null;
  isSelectedShieldCard: boolean;
  inspectedEnemyTargetIndex: number | null;
  isPlayerTurn: boolean;
  isAnimating: boolean;
  animationState: CombatAnimationState;
  onSelectKid: (kidId: string) => void;
  onShieldAlly: (targetPlayerIndex: number) => void;
  onInspectCard: (slot: BattleSlot) => void;
  onClearSelections: () => void;
  onEndTurn: () => void;
}

export const PlayerSquadColumn: React.FC<PlayerSquadColumnProps> = ({
  playerSlots,
  selectedKidId,
  isSelectedShieldCard,
  inspectedEnemyTargetIndex,
  isPlayerTurn,
  isAnimating,
  animationState,
  onSelectKid,
  onShieldAlly,
  onInspectCard,
  onClearSelections,
  onEndTurn,
}) => {
  const livingPlayers = playerSlots.filter((s) => !s.isKnockedOut);
  const allPlayersActed =
    livingPlayers.length > 0 && livingPlayers.every((s) => s.hasActed);

  return (
    <div className="squad-column player-squad">
      <div className="squad-cards-list">
        {playerSlots.map((slot, idx) => {
          const isSelected = selectedKidId === slot.kidId;
          const isShieldTargetable =
            isPlayerTurn &&
            !isAnimating &&
            isSelectedShieldCard &&
            !isSelected &&
            !slot.isKnockedOut;

          return (
            <PlayerSlotCard
              key={slot.kidId}
              slot={slot}
              index={idx}
              isSelected={isSelected}
              isShieldTargetable={isShieldTargetable}
              isEnemyTarget={inspectedEnemyTargetIndex === idx}
              isPlayerTurn={isPlayerTurn}
              isAnimating={isAnimating}
              animationState={animationState}
              onSelectKid={onSelectKid}
              onShieldAlly={onShieldAlly}
              onInspectCard={onInspectCard}
              onClearSelections={onClearSelections}
            />
          );
        })}
      </div>

      {isPlayerTurn ? (
        <button
          className={`end-turn-button ${allPlayersActed ? 'all-acted' : ''}`}
          disabled={isAnimating}
          onClick={(e) => {
            e.stopPropagation();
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
      ) : (
        <div className="squad-footer-spacer" aria-hidden="true" />
      )}
    </div>
  );
};
