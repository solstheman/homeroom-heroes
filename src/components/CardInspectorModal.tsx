import React from 'react';
import { BattleSlot, BattleState } from '../models/types';
import { getCardById, HERO_CATALOG, isShieldCard } from '../data/catalogs';
import {
  getEnemyIntentInfo,
  getPlayerNextActionPreview,
} from '../engine/battleEngine';
import { soundFx } from '../engine/audio';
import { CardDetailsCard } from './CardDetailsModal';
import { KidAvatar } from './KidAvatar';

interface CardInspectorModalProps {
  slot: BattleSlot | null;
  battle: BattleState;
  onClose: () => void;
}

export const CardInspectorModal: React.FC<CardInspectorModalProps> = ({
  slot,
  battle,
  onClose,
}) => {
  if (!slot) return null;

  const card = getCardById(slot.cardId);
  const shieldCard = isShieldCard(card);
  const heroMeta = HERO_CATALOG.find((h) => h.id === slot.kidId);
  const sideSlots = slot.isAlly ? battle.playerSlots : battle.enemySlots;

  const avatarBg = heroMeta?.color || (slot.isAlly ? '#3b82f6' : '#a855f7');

  const orderBonusActive =
    card.ability?.trigger === 'ORDER_BONUS' &&
    card.ability.orderCondition === slot.order;

  const knockedOutAllies = sideSlots.filter((s) => s.isKnockedOut).length;
  const underdogBonusActive =
    card.ability?.trigger === 'PASSIVE' &&
    card.ability.effectType === 'UNDERDOG' &&
    knockedOutAllies > 0;

  const underdogBonusVal = underdogBonusActive
    ? (card.ability?.value ?? 0) * knockedOutAllies
    : 0;

  const nextActionPreview = slot.isAlly
    ? getPlayerNextActionPreview(battle, slot.kidId)
    : null;
  const displayedEffectiveAtk = nextActionPreview
    ? nextActionPreview.projectedAtk
    : slot.currentAtk;

  const enemyIndex = !slot.isAlly
    ? battle.enemySlots.findIndex((e) => e.kidId === slot.kidId)
    : -1;
  const enemyIntent =
    enemyIndex !== -1 ? getEnemyIntentInfo(battle, enemyIndex) : null;
  const isShieldIntent = enemyIntent?.intentKind === 'SHIELD';
  const intentTargetSlot =
    enemyIntent?.effectiveTargetIndex !== null &&
      enemyIntent?.effectiveTargetIndex !== undefined
      ? isShieldIntent
        ? battle.enemySlots[enemyIntent.effectiveTargetIndex]
        : battle.playerSlots[enemyIntent.effectiveTargetIndex]
      : null;
  const intentTargetName = intentTargetSlot?.name ?? null;
  const intentTargetHero =
    !isShieldIntent && intentTargetSlot
      ? HERO_CATALOG.find((h) => h.id === intentTargetSlot.kidId)
      : null;
  const intentColor = isShieldIntent
    ? '#0e7c99'
    : intentTargetHero?.color || '#d9383a';

  return (
    <div
      className="modal-overlay"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
    >
      <div
        className="card-inspector-sheet"
        onClick={(e) => e.stopPropagation()}
        style={{
          borderTop: `4px solid ${avatarBg}`,
        }}
      >
        <div className="inspector-header">
          <div className="inspector-title-group">
            <KidAvatar
              kidId={slot.kidId}
              name={slot.name}
              color={avatarBg}
              className="inspector-avatar"
            />
            <div>
              <div className="inspector-kid-name">{slot.name}</div>
              <div className="inspector-kid-sub">
                {heroMeta?.nickname ||
                  (slot.isAlly ? 'Homeroom Hero' : 'Class Rival')}
                {slot.isAlly && !slot.isKnockedOut && (
                  <span>
                    {' '}
                    • {slot.hasActed ? `Acted (#${slot.order})` : 'Ready'}
                  </span>
                )}
              </div>
            </div>
          </div>

          <button
            className="inspector-close-btn"
            onClick={() => {
              soundFx.playTap();
              onClose();
            }}
            aria-label="Close Inspector"
          >
            ✕
          </button>
        </div>

        <div className="inspector-body">
          <div className="inspector-stats-grid">
            {shieldCard ? (
              <div className="stat-box">
                <div className="stat-box-label">Shield Grant</div>
                <div className="stat-box-val def">🔰 +{card.shield}</div>
                <div className="stat-modifier-breakdown">
                  Targets a teammate (persists across rounds)
                </div>
              </div>
            ) : (
              <div className="stat-box">
                <div className="stat-box-label">Effective Attack</div>
                <div className="stat-box-val atk">⚔️ {displayedEffectiveAtk}</div>
                <div className="stat-modifier-breakdown">
                  Base: {card.baseAtk}
                  {orderBonusActive &&
                    ` + ${card.ability?.value} (Order #${slot.order})`}
                  {!orderBonusActive &&
                    nextActionPreview &&
                    nextActionPreview.orderBonus > 0 &&
                    ` + ${nextActionPreview.orderBonus} (Next #${nextActionPreview.nextOrder})`}
                  {nextActionPreview &&
                    nextActionPreview.rallyBonus > 0 &&
                    ` + ${nextActionPreview.rallyBonus} (Rally)`}
                  {underdogBonusActive && ` + ${underdogBonusVal} (Underdog)`}
                  {slot.roundAtkModifier !== 0 &&
                    ` ${slot.roundAtkModifier > 0 ? '+' : '-'} ${Math.abs(
                      slot.roundAtkModifier
                    )} (Round Mod)`}
                </div>
              </div>
            )}

            <div className="stat-box">
              <div className="stat-box-label">Health &amp; Shield</div>
              <div className="stat-box-val def">
                ❤️ {slot.currentHp}/{slot.baseDef}
                {slot.shieldTokens > 0 && (
                  <span
                    style={{
                      color: '#0e7c99',
                      fontSize: '0.95rem',
                      marginLeft: '6px',
                    }}
                  >
                    (+{slot.shieldTokens} 🔰)
                  </span>
                )}
              </div>
              <div className="stat-modifier-breakdown">
                Max Health: {slot.baseDef}
              </div>
            </div>
          </div>

          <div className="damage-token-visualizer">
            <div className="damage-token-title">
              <span>Health Remaining</span>
              <span
                style={{
                  color:
                    slot.currentHp < slot.baseDef
                      ? 'var(--damage-token)'
                      : 'var(--safe-pip)',
                }}
              >
                {slot.currentHp} / {slot.baseDef} HP
              </span>
            </div>

            <div className="pips-row">
              {Array.from({ length: slot.baseDef }).map((_, idx) => {
                const isRemaining = idx < slot.currentHp;
                return (
                  <div
                    key={idx}
                    className={`token-pip ${isRemaining ? 'filled' : 'empty'}`}
                    title={
                      isRemaining
                        ? `Health Pip #${idx + 1}`
                        : `Lost Health #${idx + 1}`
                    }
                  >
                    {isRemaining ? '❤️' : '💥'}
                  </div>
                );
              })}
            </div>

            {slot.isKnockedOut && (
              <div className="inspector-ko-warning">
                ⚠️ Card Destroyed — Knocked out for the battle!
              </div>
            )}
          </div>

          {nextActionPreview && nextActionPreview.badges.length > 0 && (
            <div className="inspector-synergy-box">
              <div className="inspector-synergy-title">
                ✨ Available Next Action (#{nextActionPreview.nextOrder}) Bonuses
              </div>
              <div className="inspector-synergy-badges">
                {nextActionPreview.badges.map((badge) => (
                  <span key={badge.kind} className="status-pill bonus-preview-pill">
                    ✨ {badge.label}
                  </span>
                ))}
              </div>
            </div>
          )}

          <div className="inspector-equipped-card-section">
            <div className="inspector-equipped-label">
              <span>Active Card</span>
            </div>
            <CardDetailsCard card={card} inline />
          </div>

          {enemyIntent && !slot.isKnockedOut && (
            <div
              className="inspector-intent-box"
              style={{
                borderLeft: `5px solid ${intentColor}`,
                color: intentColor,
              }}
            >
              <strong>Round Intent (#{enemyIndex + 1} top-down):</strong>{' '}
              {isShieldIntent ? (
                <>
                  Shields {intentTargetName || 'teammate'} for +
                  {enemyIntent.projectedShield} 🔰
                </>
              ) : (
                <>
                  Targeting {intentTargetName || 'none'} for{' '}
                  {enemyIntent.projectedDamage} DMG
                  {enemyIntent.isRedirectedByTaunt
                    ? ' (Redirected by Taunt)'
                    : ''}
                  {enemyIntent.buffTargetIndex !== null && (
                    <span>
                      {' '}
                      • Also buffs{' '}
                      {battle.enemySlots[enemyIntent.buffTargetIndex]?.name}{' '}
                      (+{enemyIntent.buffAmount} ATK)
                    </span>
                  )}
                </>
              )}
            </div>
          )}

          <button
            className="banner-action-btn"
            style={{ width: '100%', marginTop: '4px' }}
            onClick={() => {
              soundFx.playTap();
              onClose();
            }}
          >
            Close Inspector
          </button>
        </div>
      </div>
    </div>
  );
};
