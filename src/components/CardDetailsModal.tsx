import React from 'react';
import { motion } from 'framer-motion';
import { CardDefinition } from '../models/types';
import { getAbilityTagInfo } from '../models/cardUi';
import { soundFx } from '../engine/audio';

interface CardDetailsModalProps {
  card: CardDefinition | null;
  onClose: () => void;
}

export const CardDetailsModal: React.FC<CardDetailsModalProps> = ({
  card,
  onClose,
}) => {
  if (!card) return null;

  const abilityTag = getAbilityTagInfo(card);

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
        <div
          className={`card-details-card ${
            abilityTag ? `tone-${abilityTag.tone}` : 'tone-basic'
          }`}
        >
          <div className="card-details-top-strip" />

          <div className="card-details-header">
            <h2 className="card-details-title">{card.name}</h2>
            <div className="card-details-stats">
              <span className="card-details-stat atk">⚔️ {card.baseAtk}</span>
              {card.shield !== undefined && card.shield > 0 && (
                <span className="card-details-stat shield">
                  🔰 +{card.shield}
                </span>
              )}
            </div>
          </div>

          <div className="card-details-art-band" aria-hidden="true">
            <span className="card-details-emblem">
              {abilityTag?.tone === 'atk'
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
                : `Deals ${card.baseAtk} damage with no extra card ability.`}
            </p>
          </div>

          {card.flavorText && (
            <div className="card-details-flavor">"{card.flavorText}"</div>
          )}
        </div>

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
