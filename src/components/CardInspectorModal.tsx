import React, { useState } from 'react';
import { BattleSlot, BattleState, CardDefinition } from '../models/types';
import { getCardById, HERO_CATALOG } from '../data/catalogs';
import { getEnemyIntentInfo } from '../engine/battleEngine';
import { soundFx } from '../engine/audio';
import { GameCard } from './GameCard';
import { CardDetailsModal } from './CardDetailsModal';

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
  const [inspectedCard, setInspectedCard] = useState<CardDefinition | null>(
    null
  );

  if (!slot) return null;

  const card = getCardById(slot.cardId);
  const heroMeta = HERO_CATALOG.find((h) => h.id === slot.kidId);
  const sideSlots = slot.isAlly ? battle.playerSlots : battle.enemySlots;

  const avatarBg = heroMeta?.color || (slot.isAlly ? '#3b82f6' : '#a855f7');
  const initial = slot.name.charAt(0);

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

  const enemyIndex = !slot.isAlly
    ? battle.enemySlots.findIndex((e) => e.kidId === slot.kidId)
    : -1;
  const enemyIntent =
    enemyIndex !== -1 ? getEnemyIntentInfo(battle, enemyIndex) : null;
  const intentTargetSlot =
    enemyIntent?.effectiveTargetIndex !== null &&
    enemyIntent?.effectiveTargetIndex !== undefined
      ? battle.playerSlots[enemyIntent.effectiveTargetIndex]
      : null;
  const intentTargetName = intentTargetSlot?.name ?? null;
  const intentTargetHero = intentTargetSlot
    ? HERO_CATALOG.find((h) => h.id === intentTargetSlot.kidId)
    : null;
  const intentColor = intentTargetHero?.color || '#fda4af';

  return (
    <>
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
              <div
                className="inspector-avatar"
                style={{ backgroundColor: avatarBg }}
              >
                {initial}
              </div>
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
              <div className="stat-box">
                <div className="stat-box-label">Effective Attack</div>
                <div className="stat-box-val atk">⚔️ {slot.currentAtk}</div>
                <div className="stat-modifier-breakdown">
                  Base: {card.baseAtk}
                  {orderBonusActive &&
                    ` + ${card.ability?.value} (Order #${slot.order})`}
                  {underdogBonusActive && ` + ${underdogBonusVal} (Underdog)`}
                  {slot.roundAtkModifier !== 0 &&
                    ` ${slot.roundAtkModifier > 0 ? '+' : '-'} ${Math.abs(
                      slot.roundAtkModifier
                    )} (Round Mod)`}
                </div>
              </div>

              <div className="stat-box">
                <div className="stat-box-label">Defense &amp; Shield</div>
                <div className="stat-box-val def">
                  🛡️ {slot.baseDef}
                  {slot.shieldTokens > 0 && (
                    <span
                      style={{
                        color: '#22d3ee',
                        fontSize: '0.95rem',
                        marginLeft: '6px',
                      }}
                    >
                      (+{slot.shieldTokens} 🔰)
                    </span>
                  )}
                </div>
                <div className="stat-modifier-breakdown">
                  Intrinsic DEF
                  {card.shield
                    ? ` • Card grants +${card.shield} Round Shield`
                    : ''}
                </div>
              </div>
            </div>

            <div className="damage-token-visualizer">
              <div className="damage-token-title">
                <span>Damage Tokens Accumulated</span>
                <span
                  style={{
                    color:
                      slot.damageTokens > 0
                        ? 'var(--damage-token)'
                        : 'var(--text-muted)',
                  }}
                >
                  {slot.damageTokens} / {slot.baseDef} DEF
                </span>
              </div>

              <div className="pips-row">
                {Array.from({ length: slot.baseDef }).map((_, idx) => {
                  const isDamaged = idx < slot.damageTokens;
                  return (
                    <div
                      key={idx}
                      className={`token-pip ${isDamaged ? 'filled' : 'empty'}`}
                      title={
                        isDamaged
                          ? `Damage Pip #${idx + 1}`
                          : `Safe Pip #${idx + 1}`
                      }
                    >
                      {isDamaged ? '💥' : '🛡️'}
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

            <div className="inspector-equipped-card-section">
              <div className="inspector-equipped-label">
                <span>Active Card</span>
                <span className="inspector-hold-hint">Hold card for details</span>
              </div>
              <GameCard
                card={card}
                onInspect={(inspected) => setInspectedCard(inspected)}
              />
            </div>

            {enemyIntent && !slot.isKnockedOut && (
              <div
                className="inspector-intent-box"
                style={{
                  borderColor: `${intentColor}66`,
                  background: `${intentColor}14`,
                  color: intentColor,
                }}
              >
                <strong>Round Intent (#{enemyIndex + 1} top-down):</strong>{' '}
                Targeting {intentTargetName || 'none'} for{' '}
                {enemyIntent.projectedDamage} DMG
                {enemyIntent.isRedirectedByTaunt ? ' (Redirected by Taunt)' : ''}
                {enemyIntent.buffTargetIndex !== null && (
                  <span>
                    {' '}
                    • Also buffs{' '}
                    {battle.enemySlots[enemyIntent.buffTargetIndex]?.name} (+
                    {enemyIntent.buffAmount} ATK)
                  </span>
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

      {inspectedCard && (
        <CardDetailsModal
          card={inspectedCard}
          onClose={() => setInspectedCard(null)}
        />
      )}
    </>
  );
};
