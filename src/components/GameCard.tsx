import React from 'react';
import { CardDefinition } from '../models/types';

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
  onClick?: () => void;
}

function getTriggerTag(card: CardDefinition): string | null {
  if (!card.ability) return null;
  if (card.ability.trigger === 'ORDER_BONUS') {
    return card.ability.orderCondition === 1
      ? '1ST'
      : card.ability.orderCondition === 2
      ? '2ND'
      : '3RD';
  }
  if (card.ability.trigger === 'ON_ATTACK') return 'ATK';
  if (card.ability.trigger === 'ON_HIT') return 'HIT';
  if (card.ability.trigger === 'PASSIVE') return 'PASSIVE';
  return null;
}

/**
 * Shared collectible card component used across Booster Draft and Round Card Pick
 * so cards look unmistakably identical everywhere in the game.
 */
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
  onClick,
}) => {
  const triggerTag = getTriggerTag(card);

  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={[
        'game-card',
        compact ? 'is-compact' : '',
        fillHeight ? 'is-fill' : '',
        selected ? 'is-selected' : '',
        dimmed ? 'is-dimmed' : '',
        swapCandidate ? 'is-swap-candidate' : '',
      ]
        .filter(Boolean)
        .join(' ')}
      title={card.ability ? `${card.name}: ${card.ability.description}` : card.name}
    >
      <div className="game-card-accent" />

      <div className="game-card-header">
        <span className="game-card-title">{card.name}</span>
        {badgeText && (
          <span className={`game-card-badge tone-${badgeTone}`}>
            {badgeText}
          </span>
        )}
      </div>

      <div className="game-card-stats-row">
        <span className="stat-atk">⚔️ {card.baseAtk}</span>
        {card.shield !== undefined && card.shield > 0 && (
          <span className="stat-shield">🔰 +{card.shield}</span>
        )}
        {triggerTag && <span className="game-card-trigger">{triggerTag}</span>}
      </div>

      <div
        className={`game-card-body ${card.ability ? '' : 'is-flavor'}`}
      >
        {card.ability ? card.ability.description : `"${card.flavorText}"`}
      </div>
    </button>
  );
};
