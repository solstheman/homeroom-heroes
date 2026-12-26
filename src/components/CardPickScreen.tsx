import React, { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { BattleState, CardDefinition, EncounterDefinition } from '../models/types';
import { getCardById, HERO_CATALOG } from '../data/catalogs';
import { soundFx } from '../engine/audio';
import { GameCard } from './GameCard';
import { CardDetailsModal } from './CardDetailsModal';
import { KidAvatar } from './KidAvatar';

interface CardPickScreenProps {
  battle: BattleState;
  encounter: EncounterDefinition;
  onSelectCard: (kidId: string, cardId: string) => void;
  onUndoKid: (kidId: string) => void;
  onStartRound: () => void;
  onOpenSettings: () => void;
  onReturnToOverworld?: () => void;
}

export const CardPickScreen: React.FC<CardPickScreenProps> = ({
  battle,
  encounter,
  onSelectCard,
  onUndoKid,
  onStartRound,
  onOpenSettings,
  onReturnToOverworld,
}) => {
  const [inspectedCard, setInspectedCard] = useState<CardDefinition | null>(
    null
  );

  const livingSlots = battle.playerSlots.filter((s) => !s.isKnockedOut);
  const allLivingSelected =
    livingSlots.length > 0 && livingSlots.every((s) => s.pickedCardId !== null);

  return (
    <div className="card-pick-screen">
      <header className="card-pick-header">
        <div className="card-pick-header-top">
          <div className="hud-round-pill">
            <span>⚡</span>
            <span>ROUND {battle.round}</span>
          </div>
          <div className="title-top-actions">
            <span className="card-pick-stage-label">
              {encounter.name}
            </span>
            {onReturnToOverworld && (
              <button
                type="button"
                className="hud-btn"
                onClick={() => {
                  soundFx.playTap();
                  onReturnToOverworld();
                }}
                title="Return to Campus"
                aria-label="Return to Campus"
              >
                🗺️
              </button>
            )}
            <button
              type="button"
              className="hud-btn"
              onClick={() => {
                soundFx.playTap();
                onOpenSettings();
              }}
              title="Settings"
              aria-label="Open Settings"
            >
              ⚙️
            </button>
          </div>
        </div>
        <div className="card-pick-prompt">
          Tap 1 card per hero • Hold any card for details
        </div>
      </header>

      <div className="card-pick-rows">
        {battle.playerSlots.map((slot) => {
          const hero = HERO_CATALOG.find((h) => h.id === slot.kidId);
          const heroColor = hero?.color || '#3b82f6';
          const isLocked = slot.pickedCardId !== null;

          if (slot.isKnockedOut) {
            return (
              <div key={slot.kidId} className="card-pick-row is-ko">
                <div className="pick-row-header">
                  <div className="pick-row-kid">
                    <KidAvatar
                      kidId={slot.kidId}
                      name={slot.name}
                      color={heroColor}
                    />
                    <span className="pick-row-kid-name">{slot.name}</span>
                  </div>
                  <span className="pick-row-ko-pill">💀 KNOCKED OUT</span>
                </div>
                <div className="pick-row-ko-body">
                  Out for the rest of this battle
                </div>
              </div>
            );
          }

          return (
            <div
              key={slot.kidId}
              className={`card-pick-row ${isLocked ? 'is-locked' : ''}`}
              style={{ borderLeftColor: heroColor }}
            >
              <div className="pick-row-header">
                <div className="pick-row-kid">
                  <KidAvatar
                    kidId={slot.kidId}
                    name={slot.name}
                    color={heroColor}
                  />
                  <span className="pick-row-kid-name">{slot.name}</span>
                  <span className="pick-row-def-pill">
                    ❤️ {slot.currentHp}/{slot.baseDef}
                  </span>
                  {slot.shieldTokens > 0 && (
                    <span
                      className="pick-row-shield-pill"
                      title={`Shield: ${slot.shieldTokens}`}
                    >
                      🔰 {slot.shieldTokens}
                    </span>
                  )}
                </div>

                {isLocked ? (
                  <button
                    type="button"
                    className="pick-undo-btn"
                    onClick={() => {
                      soundFx.playTap();
                      onUndoKid(slot.kidId);
                    }}
                  >
                    ↩ Undo
                  </button>
                ) : (
                  <span className="pick-row-hint">Pick 1 of 2</span>
                )}
              </div>

              <div className="pick-row-choices">
                {slot.drawnCardIds.map((cardId) => {
                  const card = getCardById(cardId);
                  const isChosen = slot.pickedCardId === cardId;
                  const isUnchosenWhileLocked = isLocked && !isChosen;

                  return (
                    <GameCard
                      key={cardId}
                      card={card}
                      fillHeight
                      selected={isChosen}
                      dimmed={isUnchosenWhileLocked}
                      badgeText={isChosen ? '✓' : undefined}
                      badgeTone="green"
                      onClick={() => {
                        if (isChosen) {
                          soundFx.playTap();
                          onUndoKid(slot.kidId);
                        } else {
                          soundFx.playCardSnap();
                          onSelectCard(slot.kidId, cardId);
                        }
                      }}
                      onInspect={(inspected) => setInspectedCard(inspected)}
                    />
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>

      <AnimatePresence>
        {allLivingSelected && (
          <motion.div
            key="start-round-bar"
            className="card-pick-footer"
            initial={{ opacity: 0, y: 24 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 24 }}
            transition={{ type: 'spring', stiffness: 360, damping: 26 }}
          >
            <button
              type="button"
              className="start-round-btn"
              onClick={() => {
                soundFx.playBell();
                onStartRound();
              }}
            >
              ▶ START ROUND {battle.round}
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {inspectedCard && (
        <CardDetailsModal
          card={inspectedCard}
          onClose={() => setInspectedCard(null)}
        />
      )}
    </div>
  );
};
