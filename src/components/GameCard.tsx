import React from 'react';
import { CardDefinition } from '../models/types';
import { isShieldCard } from '../data/catalogs';
import { getAbilityTagInfo } from '../models/cardUi';
import { useLongPress } from '../hooks/useLongPress';
import { soundFx } from '../engine/audio';

export interface GameCardProps {
  card: CardDefinition;
  selected?: boolean;
  disabled?: boolean;
  dimmed?: boolean;
  swapCandidate?: boolean;
  badgeText?: string;
  badgeTone?: 'green' | 'gold' | 'amber';
  compact?: boolean;
  fillHeight?: boolean;
  showDescription?: boolean;
  onClick?: () => void;
  onInspect?: (card: CardDefinition) => void;
}

export const GameCard: React.FC<GameCardProps> = ({
  card,
  selected = false,
  disabled = false,
  dimmed = false,
  swapCandidate = false,
  badgeText,
  badgeTone = 'green',
  compact = false,
  fillHeight = false,
  showDescription,
  onClick,
  onInspect,
}) => {
  const abilityTag = getAbilityTagInfo(card);
  const shieldCard = isShieldCard(card);
  const shouldShowDescription = showDescription ?? !compact;
  const descriptionText = card.ability
    ? card.ability.description
    : shieldCard
      ? `Grants +${card.shield} persistent Shield to an ally.`
      : `Deals ${card.baseAtk} damage.`;

  const longPressHandlers = useLongPress({
    onLongPress: () => {
      if (!onInspect) return;
      soundFx.playCardSnap();
      onInspect(card);
    },
    onClick: () => {
      if (disabled) return;
      onClick?.();
    },
  });

  return (
    <button
      type="button"
      aria-disabled={disabled || undefined}
      {...longPressHandlers}
      className={[
        'game-card',
        compact ? 'is-compact' : '',
        fillHeight ? 'is-fill' : '',
        selected ? 'is-selected' : '',
        disabled ? 'is-disabled' : '',
        dimmed ? 'is-dimmed' : '',
        swapCandidate ? 'is-swap-candidate' : '',
      ]
        .filter(Boolean)
        .join(' ')}
      title={
        card.ability
          ? `${card.name}: ${card.ability.description}`
          : shieldCard
          ? `${card.name}: Grants +${card.shield} Shield to a teammate (persists across rounds)`
          : card.name
      }
    >
      <div className="game-card-accent" />

      <div className="game-card-top">
        <div className="game-card-header">
          <span className="game-card-title">{card.name}</span>
          {badgeText && (
            <span className={`game-card-badge tone-${badgeTone}`}>
              {badgeText}
            </span>
          )}
        </div>

        <div className="game-card-stats-row">
          {shieldCard ? (
            <span className="stat-shield">🔰 +{card.shield}</span>
          ) : (
            <span className="stat-atk">⚔️ {card.baseAtk}</span>
          )}
        </div>
      </div>

      {shouldShowDescription && (
        <p className="game-card-desc">{descriptionText}</p>
      )}

      {abilityTag && (
        <div className="game-card-tags-row">
          <span className={`game-card-ability-tag tone-${abilityTag.tone}`}>
            {abilityTag.label}
          </span>
        </div>
      )}
    </button>
  );
};
