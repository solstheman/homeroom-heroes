import React, { useState } from 'react';
import { motion } from 'framer-motion';
import { CardDefinition, EncounterDefinition, SquadMember } from '../models/types';
import { DraftPick } from '../engine/runManager';
import { getCardById, HERO_CATALOG } from '../data/catalogs';
import { soundFx } from '../engine/audio';
import { GameCard } from './GameCard';
import { CardDetailsModal } from './CardDetailsModal';

interface PackDraftScreenProps {
  squad: SquadMember[];
  boosterPackIds: Record<string, string[]>;
  nextEncounter?: EncounterDefinition;
  rewardSourceName?: string;
  onCompleteDraft: (picks: DraftPick[]) => void;
  onOpenSettings: () => void;
}

type KidDraftStatus = 'pending' | 'picking_swap' | 'upgraded' | 'skipped';

interface KidDraftSelection {
  status: KidDraftStatus;
  newCardId: string | null;
  replacedCardId: string | null;
}

export const PackDraftScreen: React.FC<PackDraftScreenProps> = ({
  squad,
  boosterPackIds,
  nextEncounter,
  rewardSourceName,
  onCompleteDraft,
  onOpenSettings,
}) => {
  const [activeTabKidId, setActiveTabKidId] = useState<string>(
    squad[0]?.kidId || 'leo'
  );
  const [inspectedCard, setInspectedCard] = useState<CardDefinition | null>(
    null
  );

  const [draftSelections, setDraftSelections] = useState<
    Record<string, KidDraftSelection>
  >(() => {
    const initial: Record<string, KidDraftSelection> = {};
    for (const m of squad) {
      initial[m.kidId] = {
        status: 'pending',
        newCardId: null,
        replacedCardId: null,
      };
    }
    return initial;
  });

  const activeMember =
    squad.find((m) => m.kidId === activeTabKidId) || squad[0];
  const heroMeta = HERO_CATALOG.find((h) => h.id === activeMember.kidId);
  const packOptions = (boosterPackIds[activeMember.kidId] || []).map((id) =>
    getCardById(id)
  );
  const currentSelection = draftSelections[activeMember.kidId] || {
    status: 'pending',
    newCardId: null,
    replacedCardId: null,
  };

  const handleSelectBoosterCard = (newCardId: string) => {
    soundFx.playCardSnap();
    setDraftSelections((prev) => {
      const existing = prev[activeMember.kidId];
      if (existing?.newCardId === newCardId) {
        return {
          ...prev,
          [activeMember.kidId]: {
            status: 'pending',
            newCardId: null,
            replacedCardId: null,
          },
        };
      }

      return {
        ...prev,
        [activeMember.kidId]: {
          status: 'picking_swap',
          newCardId,
          replacedCardId: null,
        },
      };
    });
  };

  const handleSelectSwapSlot = (oldCardId: string) => {
    if (!currentSelection.newCardId) return;
    soundFx.playCardSnap();
    setDraftSelections((prev) => {
      const existing = prev[activeMember.kidId];
      if (existing?.replacedCardId === oldCardId) {
        return {
          ...prev,
          [activeMember.kidId]: {
            status: 'picking_swap',
            newCardId: existing.newCardId,
            replacedCardId: null,
          },
        };
      }
      return {
        ...prev,
        [activeMember.kidId]: {
          status: 'upgraded',
          newCardId: existing.newCardId,
          replacedCardId: oldCardId,
        },
      };
    });
  };

  const needsSwapSelection = currentSelection.status === 'picking_swap';

  const unresolvedKids = squad.filter((m) => {
    const status = draftSelections[m.kidId]?.status;
    return status !== 'upgraded' && status !== 'skipped';
  });
  const allKidsResolved = unresolvedKids.length === 0;
  const resolvedCount = squad.length - unresolvedKids.length;

  const nextUnresolvedOtherKid = unresolvedKids.find(
    (m) => m.kidId !== activeMember.kidId
  );

  const handleSubmit = () => {
    const picks: DraftPick[] = [];
    for (const member of squad) {
      const sel = draftSelections[member.kidId];
      if (sel?.status === 'upgraded' && sel.newCardId && sel.replacedCardId) {
        picks.push({
          kidId: member.kidId,
          newCardId: sel.newCardId,
          replacedCardId: sel.replacedCardId,
        });
      }
    }

    soundFx.playBell();
    onCompleteDraft(picks);
  };

  const handlePrimaryButton = () => {
    // Nothing finalized yet for active kid -> Skip this kid and move to next unresolved kid
    if (
      currentSelection.status === 'pending' ||
      currentSelection.status === 'picking_swap'
    ) {
      soundFx.playTap();
      setDraftSelections((prev) => ({
        ...prev,
        [activeMember.kidId]: {
          status: 'skipped',
          newCardId: null,
          replacedCardId: null,
        },
      }));
      if (nextUnresolvedOtherKid) {
        setActiveTabKidId(nextUnresolvedOtherKid.kidId);
      }
      return;
    }

    // Active kid is resolved, advance to next unresolved kid if any remain
    if (nextUnresolvedOtherKid) {
      soundFx.playTap();
      setActiveTabKidId(nextUnresolvedOtherKid.kidId);
      return;
    }

    // All 3 kids resolved -> start next stage
    if (allKidsResolved) {
      handleSubmit();
    }
  };

  let primaryLabel = 'SKIP';
  let primaryVariant: 'skip' | 'next' | 'launch' = 'skip';

  if (
    currentSelection.status === 'pending' ||
    currentSelection.status === 'picking_swap'
  ) {
    primaryLabel = 'SKIP';
    primaryVariant = 'skip';
  } else if (nextUnresolvedOtherKid) {
    primaryLabel = 'NEXT →';
    primaryVariant = 'next';
  } else {
    primaryLabel = nextEncounter
      ? `START STAGE ${nextEncounter.stage} →`
      : '🗺️ RETURN TO CAMPUS →';
    primaryVariant = 'launch';
  }

  return (
    <div className="draft-screen">
      <header className="draft-header">
        <div className="draft-badge-row">
          <span className="hud-stage-badge">Booster Pack</span>
          <div className="title-top-actions">
            <span className="draft-next-stage">
              {nextEncounter
                ? `Next: Stage ${nextEncounter.stage} — ${nextEncounter.name}`
                : rewardSourceName
                  ? `Reward: ${rewardSourceName}`
                  : 'Campus Reward'}
            </span>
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
        <h2 className="draft-title">Upgrade Your Squad ({resolvedCount}/3)</h2>
        <p className="draft-subtitle">
          Pick 1 card to swap into {activeMember.name}&apos;s deck, or skip. Hold any card for details.
        </p>
      </header>

      {/* Kid Selector Tabs */}
      <div className="draft-kid-tabs">
        {squad.map((member) => {
          const meta = HERO_CATALOG.find((h) => h.id === member.kidId);
          const status = draftSelections[member.kidId]?.status || 'pending';
          const isActive = member.kidId === activeMember.kidId;

          return (
            <button
              key={member.kidId}
              className={`draft-kid-tab ${isActive ? 'active' : ''}`}
              style={{
                borderBottomColor: isActive ? meta?.color || '#f59e0b' : 'transparent',
              }}
              onClick={() => {
                soundFx.playTap();
                setActiveTabKidId(member.kidId);
              }}
            >
              <span
                className="draft-tab-dot"
                style={{ backgroundColor: meta?.color || '#3b82f6' }}
              />
              <span>{member.name}</span>
              {status === 'upgraded' && <span className="draft-check">✓</span>}
              {status === 'skipped' && <span className="draft-skip-tag">SKIP</span>}
              {status === 'picking_swap' && <span className="draft-pending-dot">!</span>}
              {status === 'pending' && <span className="draft-pending-dot">•</span>}
            </button>
          );
        })}
      </div>

      {/* Scrollable Body */}
      <div className="draft-body">
        <section className="draft-section">
          <div className="draft-section-header">
            <span>🎒 Booster Pack ({activeMember.name})</span>
          </div>

          <div className="draft-cards-grid">
            {packOptions.map((card) => {
              const isPicked = currentSelection.newCardId === card.id;
              const isOtherWhilePicked =
                Boolean(currentSelection.newCardId) && !isPicked;
              return (
                <motion.div
                  key={card.id}
                  whileTap={{ scale: 0.97 }}
                  style={{ display: 'flex' }}
                >
                  <GameCard
                    card={card}
                    compact
                    fillHeight
                    selected={isPicked}
                    dimmed={isOtherWhilePicked}
                    badgeText={isPicked ? 'PICKED' : undefined}
                    badgeTone="gold"
                    onClick={() => handleSelectBoosterCard(card.id)}
                    onInspect={(inspected) => setInspectedCard(inspected)}
                  />
                </motion.div>
              );
            })}
          </div>
        </section>

        {/* Active Kid's 6-Card Deck (3x2 Square Card Grid) */}
        <section className="draft-section">
          <div className="draft-section-header">
            <span className={needsSwapSelection ? 'swap-prompt-highlight' : ''}>
              {needsSwapSelection
                ? `🔄 Step 2: Tap a card to swap for ${
                    getCardById(currentSelection.newCardId!).name
                  }`
                : `🃏 ${activeMember.name}'s Deck (❤️ ${
                    heroMeta?.baseDef ?? activeMember.baseDef ?? 8
                  } DEF)`}
            </span>
          </div>

          <div className="draft-cards-grid">
            {activeMember.deck.map((origCardId) => {
              const isReplacedSlot =
                Boolean(currentSelection.newCardId) &&
                currentSelection.replacedCardId === origCardId;
              const displayedId = isReplacedSlot
                ? currentSelection.newCardId!
                : origCardId;
              const card = getCardById(displayedId);
              const canClickThis = Boolean(currentSelection.newCardId);

              return (
                <GameCard
                  key={origCardId}
                  card={card}
                  compact
                  fillHeight
                  selected={isReplacedSlot}
                  swapCandidate={Boolean(currentSelection.newCardId && !isReplacedSlot)}
                  disabled={!canClickThis}
                  badgeText={
                    isReplacedSlot
                      ? 'NEW'
                      : needsSwapSelection
                      ? 'SWAP'
                      : undefined
                  }
                  badgeTone={isReplacedSlot ? 'green' : 'amber'}
                  onClick={() => {
                    if (canClickThis) {
                      handleSelectSwapSlot(origCardId);
                    }
                  }}
                  onInspect={(inspected) => setInspectedCard(inspected)}
                />
              );
            })}
          </div>
        </section>
      </div>

      {/* Footer with One Big Contextual Button */}
      <footer className="draft-footer" style={{ borderTopColor: heroMeta?.color }}>
        <button
          className={`draft-launch-btn variant-${primaryVariant}`}
          onClick={handlePrimaryButton}
        >
          {primaryLabel}
        </button>
      </footer>

      {inspectedCard && (
        <CardDetailsModal
          card={inspectedCard}
          onClose={() => setInspectedCard(null)}
        />
      )}
    </div>
  );
};
