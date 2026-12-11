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
  getEnemyIntentInfo,
  getEnemyTargetBonusPreview,
  EnemyIntentInfo,
  EnemyTargetBonusPreview,
} from '../engine/battleEngine';
import { soundFx } from '../engine/audio';
import { useLongPress } from '../hooks/useLongPress';
import { SlotCombatEffects } from './SlotCombatEffects';

interface EnemySlotCardProps {
  slot: BattleSlot;
  index: number;
  intentInfo: EnemyIntentInfo | null;
  targetBonus: EnemyTargetBonusPreview | null;
  playerSlots: BattleSlot[];
  enemySlots: BattleSlot[];
  isInspected: boolean;
  isShieldTarget: boolean;
  hasSelectedAttacker: boolean;
  isPlayerTurn: boolean;
  isAnimating: boolean;
  animationState: CombatAnimationState;
  onEnemyClick: (enemyIndex: number) => void;
  onInspectCard: (slot: BattleSlot) => void;
}

const EnemySlotCard: React.FC<EnemySlotCardProps> = ({
  slot,
  index,
  intentInfo,
  targetBonus,
  playerSlots,
  enemySlots,
  isInspected,
  isShieldTarget,
  hasSelectedAttacker,
  isPlayerTurn,
  isAnimating,
  animationState,
  onEnemyClick,
  onInspectCard,
}) => {
  const card = getCardById(slot.cardId);
  const shieldCard = isShieldCard(card);
  const avatarBg = '#7838c9';
  const isBuffed = !shieldCard && slot.currentAtk > card.baseAtk;
  const isDebuffed = !shieldCard && slot.currentAtk < card.baseAtk;

  const isLunging =
    animationState.lungingActor?.side === 'ENEMY' &&
    animationState.lungingActor.index === index;
  const isHit =
    animationState.hitTarget?.side === 'ENEMY' &&
    animationState.hitTarget.index === index;
  const cardCallouts = animationState.floatingCallouts.filter(
    (c) => c.side === 'ENEMY' && c.index === index
  );

  const isShieldIntent = intentInfo?.intentKind === 'SHIELD';
  const targetSlot =
    intentInfo?.effectiveTargetIndex !== null &&
      intentInfo?.effectiveTargetIndex !== undefined
      ? isShieldIntent
        ? enemySlots[intentInfo.effectiveTargetIndex]
        : playerSlots[intentInfo.effectiveTargetIndex]
      : null;
  const targetHero =
    !isShieldIntent && targetSlot
      ? HERO_CATALOG.find((h) => h.id === targetSlot.kidId)
      : null;
  const targetColor = isShieldIntent ? '#0e7c99' : targetHero?.color || '#d9383a';

  const buffTargetName =
    intentInfo?.buffTargetIndex !== null &&
      intentInfo?.buffTargetIndex !== undefined
      ? enemySlots[intentInfo.buffTargetIndex]?.name
      : null;

  const longPressHandlers = useLongPress({
    onLongPress: () => {
      if (isAnimating) return;
      soundFx.playCardSnap();
      onInspectCard(slot);
    },
    onClick: () => {
      if (isAnimating || slot.isKnockedOut) return;
      if (isPlayerTurn) {
        onEnemyClick(index);
      } else {
        soundFx.playCardSnap();
        onInspectCard(slot);
      }
    },
  });

  const inspectedBorderStyle =
    isInspected && !slot.isKnockedOut && targetSlot
      ? {
        outline: `3px solid ${targetColor}`,
        outlineOffset: '1px',
      }
      : isShieldTarget && !slot.isKnockedOut
        ? {
          outline: '3px solid #0e95b5',
          outlineOffset: '1px',
        }
        : undefined;

  const isBonusTarget =
    hasSelectedAttacker && Boolean(targetBonus) && !slot.isKnockedOut;
  const bonusLabel = targetBonus
    ? targetBonus.badges.map((b) => b.label).join(' • ')
    : null;

  return (
    <motion.div
      id={`enemy-slot-${index}`}
      className={`slot-card enemy-card ${slot.isKnockedOut ? 'knocked-out' : ''} ${isInspected && !slot.isKnockedOut ? 'inspected-enemy' : ''
        } ${hasSelectedAttacker && !slot.isKnockedOut ? 'attackable-enemy' : ''
        } ${isBonusTarget ? 'bonus-target-enemy' : ''} ${slot.hasTaunt ? 'has-taunt' : ''} ${isLunging ? 'lunging-card' : ''}`}
      style={inspectedBorderStyle}
      animate={getSlotMotionAnimate(isLunging, isHit, false)}
      transition={getSlotMotionTransition(isHit)}
      {...longPressHandlers}
      title={
        isBonusTarget && bonusLabel
          ? `Bonus target (${bonusLabel}) • Tap to attack • Long-press for details`
          : hasSelectedAttacker
            ? 'Tap to attack • Long-press for details'
            : 'Tap to toggle intent • Long-press for details'
      }
    >
      <SlotCombatEffects
        isHit={isHit}
        isKnockedOut={slot.isKnockedOut}
        callouts={cardCallouts}
      />

      {isBonusTarget && bonusLabel && (
        <span className="bonus-target-pill">✨ {bonusLabel}</span>
      )}

      {slot.hasTaunt && !slot.isKnockedOut && (
        <span className="taunt-pill">TAUNT</span>
      )}

      <div className="slot-header">
        <div className="kid-avatar" style={{ backgroundColor: avatarBg }}>
          {slot.name.charAt(0)}
        </div>

        <div className="slot-kid-meta">
          <div className="slot-kid-name">{slot.name}</div>
          <div className="slot-card-name">{card.name}</div>
        </div>
      </div>

      <div className="slot-stats-row">
        {shieldCard ? (
          <div
            className="stat-shield"
            title={`Grants +${card.shield} Round Shield to enemy teammate`}
          >
            <span>🔰</span>
            <span>+{card.shield}</span>
          </div>
        ) : (
          <div
            className={`stat-atk ${isBuffed ? 'is-buffed' : ''} ${isDebuffed ? 'is-debuffed' : ''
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
          {intentInfo ? (
            <div className="intent-summary-box">
              <div className="intent-top-row">
                <span className="intent-target-line" style={{ color: targetColor }}>
                  {isShieldIntent ? (
                    <>
                      🔰 {targetSlot ? targetSlot.name : 'None'} • +
                      {intentInfo.projectedShield}
                    </>
                  ) : (
                    <>
                      🎯 {targetSlot ? targetSlot.name : 'None'} •{' '}
                      {intentInfo.projectedDamage} DMG
                      {intentInfo.isRedirectedByTaunt ? ' (Taunt)' : ''}
                    </>
                  )}
                </span>
                {hasSelectedAttacker && (
                  <span className="status-pill attack-prompt">⚔️</span>
                )}
              </div>
              {buffTargetName && (
                <span className="intent-buff-line">
                  ✨ +{intentInfo.buffAmount} ATK → {buffTargetName}
                </span>
              )}
            </div>
          ) : hasSelectedAttacker ? (
            <span className="status-pill attack-prompt">⚔️ ATTACK</span>
          ) : null}
        </div>
      )}
    </motion.div>
  );
};

interface EnemySquadColumnProps {
  battle: BattleState;
  selectedPlayerKidId: string | null;
  isSelectedShieldCard: boolean;
  inspectedEnemyIndex: number | null;
  inspectedShieldTargetIndex: number | null;
  isPlayerTurn: boolean;
  isAnimating: boolean;
  animationState: CombatAnimationState;
  onEnemyClick: (enemyIndex: number) => void;
  onInspectCard: (slot: BattleSlot) => void;
}

export const EnemySquadColumn: React.FC<EnemySquadColumnProps> = ({
  battle,
  selectedPlayerKidId,
  isSelectedShieldCard,
  inspectedEnemyIndex,
  inspectedShieldTargetIndex,
  isPlayerTurn,
  isAnimating,
  animationState,
  onEnemyClick,
  onInspectCard,
}) => {
  const hasSelectedAttacker =
    isPlayerTurn &&
    !isAnimating &&
    selectedPlayerKidId !== null &&
    !isSelectedShieldCard;

  return (
    <div className="squad-column enemy-squad">
      <div className="squad-cards-list">
        {battle.enemySlots.map((slot, idx) => (
          <EnemySlotCard
            key={slot.kidId || idx}
            slot={slot}
            index={idx}
            intentInfo={getEnemyIntentInfo(battle, idx)}
            targetBonus={
              hasSelectedAttacker && selectedPlayerKidId
                ? getEnemyTargetBonusPreview(battle, selectedPlayerKidId, idx)
                : null
            }
            playerSlots={battle.playerSlots}
            enemySlots={battle.enemySlots}
            isInspected={inspectedEnemyIndex === idx}
            isShieldTarget={inspectedShieldTargetIndex === idx}
            hasSelectedAttacker={hasSelectedAttacker}
            isPlayerTurn={isPlayerTurn}
            isAnimating={isAnimating}
            animationState={animationState}
            onEnemyClick={onEnemyClick}
            onInspectCard={onInspectCard}
          />
        ))}
      </div>
    </div>
  );
};
