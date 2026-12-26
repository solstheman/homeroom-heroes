import React from 'react';
import { motion } from 'framer-motion';
import { CardDefinition } from '../models/types';
import { isShieldCard } from '../data/catalogs';
import { getAbilityTagInfo } from '../models/cardUi';
import { soundFx } from '../engine/audio';

interface CardDetailsCardProps {
  card: CardDefinition;
  inline?: boolean;
}

export const CardDetailsCard: React.FC<CardDetailsCardProps> = ({
  card,
  inline = false,
}) => {
  const abilityTag = getAbilityTagInfo(card);
  const shieldCard = isShieldCard(card);

  return (
    <div
      className={`card-details-card ${
        abilityTag ? `tone-${abilityTag.tone}` : 'tone-basic'
      }${inline ? ' is-inline' : ''}`}
    >
      <div className="card-details-top-strip" />

      <div className="card-details-header">
        {inline ? (
          <h3 className="card-details-title">{card.name}</h3>
        ) : (
          <h2 className="card-details-title">{card.name}</h2>
        )}
        <div className="card-details-stats">
          {shieldCard ? (
            <span className="card-details-stat shield">
              🔰 +{card.shield}
            </span>
          ) : (
            <span className="card-details-stat atk">⚔️ {card.baseAtk}</span>
          )}
        </div>
      </div>

      {!inline && (
        <div className="card-details-art-band" aria-hidden="true">
          <span className="card-details-emblem">
            {abilityTag?.tone === 'shield'
              ? '🔰'
              : abilityTag?.tone === 'atk'
              ? '⚡'
              : abilityTag?.tone === 'hit'
              ? '🛡️'
              : abilityTag?.tone === 'order'
              ? '⏱️'
              : abilityTag?.tone === 'passive'
              ? '✨'
              : '🃏'}
          </span>
        </div>
      )}

      <div className="card-details-rules-box">
        {abilityTag ? (
          <span
            className={`game-card-ability-tag card-details-tag tone-${abilityTag.tone}`}
          >
            {abilityTag.label}
          </span>
        ) : (
          <span className="card-details-basic-tag">BASIC ATTACK</span>
        )}

        <p className="card-details-description">
          {card.ability
            ? card.ability.description
            : shieldCard
            ? `Grants +${card.shield} Shield to a teammate. Absorbs damage from attacks before health and persists across rounds.`
            : `Deals ${card.baseAtk} damage with no extra card ability.`}
        </p>
      </div>

      {card.flavorText && (
        <div className="card-details-flavor">"{card.flavorText}"</div>
      )}
    </div>
  );
};

interface CardDetailsModalProps {
  card: CardDefinition | null;
  onClose: () => void;
}

export const CardDetailsModal: React.FC<CardDetailsModalProps> = ({
  card,
  onClose,
}) => {
  if (!card) return null;

  return (
    <div
      className="modal-overlay card-details-overlay"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={`${card.name} details`}
    >
      <motion.div
        className="card-details-wrapper"
        onClick={(e) => e.stopPropagation()}
        initial={{ scale: 0.92, opacity: 0, y: 12 }}
        animate={{ scale: 1, opacity: 1, y: 0 }}
        transition={{ type: 'spring', stiffness: 340, damping: 24 }}
      >
        <CardDetailsCard card={card} />

        <button
          type="button"
          className="card-details-close-btn"
          onClick={() => {
            soundFx.playTap();
            onClose();
          }}
        >
          Close Card
        </button>
      </motion.div>
    </div>
  );
};
