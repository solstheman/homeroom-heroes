import React from 'react';
import { motion } from 'framer-motion';
import { BattleSlot, BattleState } from '../models/types';
import {
  CombatAnimationState,
  getSlotMotionAnimate,
  getSlotMotionTransition,
} from '../models/combatFeedback';
import { getCardById, HERO_CATALOG, isShieldCard } from '../data/catalogs';
import {
  getPlayerNextActionPreview,
  PlayerNextActionPreview,
} from '../engine/battleEngine';
import { soundFx } from '../engine/audio';
import { useLongPress } from '../hooks/useLongPress';
import { SlotCombatEffects } from './SlotCombatEffects';
import { KidAvatar } from './KidAvatar';

interface PlayerSlotCardProps {
  slot: BattleSlot;
  index: number;
  bonusPreview: PlayerNextActionPreview | null;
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
  bonusPreview,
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
  const displayedAtk = bonusPreview ? bonusPreview.projectedAtk : slot.currentAtk;
  const isPreviewBoosted =
    !shieldCard &&
    Boolean(bonusPreview && bonusPreview.projectedAtk > slot.currentAtk);
  const isBuffed = !shieldCard && displayedAtk > card.baseAtk;
  const isDebuffed = !shieldCard && displayedAtk < card.baseAtk;
  const hasBonusBadges = Boolean(bonusPreview && bonusPreview.badges.length > 0);
  const bonusPillText =
    bonusPreview && bonusPreview.badges.length > 0
      ? bonusPreview.badges.length === 1
        ? bonusPreview.badges[0].label
        : `+${bonusPreview.totalBonus} (${bonusPreview.badges.length})`
      : null;
  const bonusPillTitle =
    bonusPreview && bonusPreview.badges.length > 0
      ? bonusPreview.badges.map((b) => b.label).join(' • ')
      : undefined;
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
      className={`slot-card ${slot.isKnockedOut ? 'knocked-out' : ''} ${slot.hasActed && !slot.isKnockedOut && !isShieldTargetable ? 'acted-card' : ''
        } ${isSelected ? 'selected-attacker' : ''} ${isShieldTargetable ? 'shieldable-ally' : ''
        } ${isEnemyTarget && !slot.isKnockedOut ? 'enemy-intent-target' : ''} ${slot.hasTaunt ? 'has-taunt' : ''
        } ${isLunging ? 'lunging-card' : ''}`}
      style={
        !isSelected && !isShieldTargetable && isEnemyTarget && !slot.isKnockedOut
          ? {
            outline: `3px solid ${avatarBg}`,
            outlineOffset: '1px',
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
            className={`stat-atk ${isBuffed ? 'is-buffed' : ''} ${isDebuffed ? 'is-debuffed' : ''
              } ${isPreviewBoosted ? 'is-preview-buffed' : ''}`}
            title={bonusPillTitle}
          >
            <span>⚔️</span>
            <span>{displayedAtk}</span>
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
            <span>❤️</span>
            <span>
              {slot.currentHp}/{slot.baseDef}
            </span>
          </div>
        </div>
      </div>

      <div
        className="damage-pip-bar"
        title={`Health: ${slot.currentHp}/${slot.baseDef}`}
      >
        {Array.from({ length: slot.baseDef }).map((_, pIdx) => (
          <div
            key={pIdx}
            className={`pip ${pIdx < slot.currentHp ? 'filled' : 'empty'}`}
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
            <>
              <span className="status-pill selected">PICK TARGET →</span>
              {hasBonusBadges && bonusPillText && (
                <span
                  className="status-pill bonus-preview-pill"
                  title={bonusPillTitle}
                >
                  ✨ {bonusPillText}
                </span>
              )}
            </>
          ) : canAct ? (
            <>
              <span className="status-pill ready">READY</span>
              {hasBonusBadges && bonusPillText && (
                <span
                  className="status-pill bonus-preview-pill"
                  title={bonusPillTitle}
                >
                  ✨ {bonusPillText}
                </span>
              )}
            </>
          ) : (
            <span className="status-pill idle">WAITING</span>
          )}
        </div>
      )}
    </motion.div>
  );
};

interface PlayerSquadColumnProps {
  battle: BattleState;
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
}

export const PlayerSquadColumn: React.FC<PlayerSquadColumnProps> = ({
  battle,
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
}) => {
  return (
    <div className="squad-column player-squad">
      <div className="squad-cards-list">
        {battle.playerSlots.map((slot, idx) => {
          const isSelected = selectedKidId === slot.kidId;
          const isShieldTargetable =
            isPlayerTurn &&
            !isAnimating &&
            isSelectedShieldCard &&
            !isSelected &&
            !slot.isKnockedOut;
          const bonusPreview = getPlayerNextActionPreview(battle, slot.kidId);

          return (
            <PlayerSlotCard
              key={slot.kidId}
              slot={slot}
              index={idx}
              bonusPreview={bonusPreview}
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
    </div>
  );
};
