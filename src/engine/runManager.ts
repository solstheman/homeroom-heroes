import { RunStateJSON, SquadMember, CardDefinition, Squad } from '../models/types';
import {
  HERO_CATALOG,
  ENCOUNTER_CATALOG,
  CARD_CATALOG,
} from '../data/catalogs';
import { initBattle } from './battleEngine';

/**
 * Initializes a new run starting with the 3 default heroes and their starter decks.
 */
export function createInitialRun(): RunStateJSON {
  const squad: SquadMember[] = HERO_CATALOG.map((hero) => ({
    kidId: hero.id,
    name: hero.name,
    baseDef: hero.baseDef,
    deck: [...hero.deck],
    activeCardId: hero.defaultCardId,
  }));

  const initialRun: RunStateJSON = {
    runId: `run_${Date.now()}`,
    currentEncounterIndex: 0,
    squad,
    activeBattle: null,
    pendingBoosterPack: null,
    isRunComplete: false,
    isRunDefeated: false,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  return startCurrentEncounter(initialRun);
}

/**
 * Starts the battle for the encounter currently pointed to by `currentEncounterIndex`.
 */
export function startCurrentEncounter(run: RunStateJSON): RunStateJSON {
  if (run.currentEncounterIndex >= ENCOUNTER_CATALOG.length) {
    return {
      ...run,
      isRunComplete: true,
      activeBattle: null,
      pendingBoosterPack: null,
      updatedAt: new Date().toISOString(),
    };
  }

  const encounter = ENCOUNTER_CATALOG[run.currentEncounterIndex];
  const battle = initBattle(run.squad, encounter);

  return {
    ...run,
    activeBattle: battle,
    pendingBoosterPack: null,
    isRunDefeated: false,
    updatedAt: new Date().toISOString(),
  };
}

/**
 * Restarts the current encounter while preserving the squad's drafted decks and active cards.
 */
export function retryCurrentEncounter(run: RunStateJSON): RunStateJSON {
  return startCurrentEncounter({
    ...run,
    isRunDefeated: false,
    pendingBoosterPack: null,
  });
}

/**
 * Generates booster pack card options after an encounter victory.
 * Returns 3 card choices per squad member not currently in the squad's decks.
 */
export function generateBoosterPack(
  squad: SquadMember[] | Squad
): Record<string, CardDefinition[]> {
  const members = Array.isArray(squad) ? squad : squad.squadMembers;
  const allCards = Array.isArray(squad)
    ? squad.flatMap((m) => m.deck)
    : (squad.allCards ?? squad.squadMembers.flatMap((m) => m.deck));

  const candidateCards = CARD_CATALOG.filter(
    (c) => !c.isBossOnly && !allCards.includes(c.id)
  );

  const result: Record<string, CardDefinition[]> = {};
  for (const member of members) {
    const shuffled = [...candidateCards].sort(() => 0.5 - Math.random());
    result[member.kidId] = shuffled.slice(0, 3);
  }

  return result;
}

export interface DraftPick {
  kidId: string;
  newCardId: string;
  replacedCardId: string;
}

/**
 * Applies draft card picks, upgrading each kid's 6-card deck.
 */
export function applyDraft(
  run: RunStateJSON,
  picks: DraftPick[]
): RunStateJSON {
  const nextSquad = run.squad.map((member) => {
    const pick = picks.find((p) => p.kidId === member.kidId);
    if (!pick) return member;

    const nextDeck = member.deck.map((cId) =>
      cId === pick.replacedCardId ? pick.newCardId : cId
    );

    const nextActiveCardId =
      member.activeCardId === pick.replacedCardId
        ? pick.newCardId
        : member.activeCardId;

    return {
      ...member,
      deck: nextDeck,
      activeCardId: nextActiveCardId,
    };
  });

  return {
    ...run,
    squad: nextSquad,
    updatedAt: new Date().toISOString(),
  };
}

/**
 * Sets which card each kid deploys into battle.
 */
export function setSquadActiveCards(
  run: RunStateJSON,
  activeCards: { [kidId: string]: string }
): RunStateJSON {
  const nextSquad = run.squad.map((member) => {
    const chosenCard = activeCards[member.kidId];
    if (chosenCard && member.deck.includes(chosenCard)) {
      return { ...member, activeCardId: chosenCard };
    }
    return member;
  });

  return {
    ...run,
    squad: nextSquad,
    updatedAt: new Date().toISOString(),
  };
}

/**
 * Transitions from a victorious battle into Booster Pack Draft (stages 1-3)
 * or marks the entire gauntlet run complete after Stage 4 (The Administration).
 */
export function enterBoosterDraft(run: RunStateJSON): RunStateJSON {
  const nextIndex = run.currentEncounterIndex + 1;
  if (nextIndex >= ENCOUNTER_CATALOG.length) {
    return {
      ...run,
      currentEncounterIndex: nextIndex,
      isRunComplete: true,
      activeBattle: null,
      pendingBoosterPack: null,
      updatedAt: new Date().toISOString(),
    };
  }

  const pack = generateBoosterPack(run.squad);
  const packIds: Record<string, string[]> = {};
  for (const [kidId, cards] of Object.entries(pack)) {
    packIds[kidId] = cards.map((c) => c.id);
  }

  return {
    ...run,
    activeBattle: null,
    pendingBoosterPack: packIds,
    updatedAt: new Date().toISOString(),
  };
}

/**
 * Applies booster draft picks + active card selections, clears the draft state,
 * and launches the next encounter in the gauntlet.
 */
export function completeDraftAndAdvance(
  run: RunStateJSON,
  picks: DraftPick[],
  activeCards?: { [kidId: string]: string }
): RunStateJSON {
  const drafted = applyDraft(run, picks);
  const equipped = activeCards
    ? setSquadActiveCards(drafted, activeCards)
    : drafted;
  return advanceToNextEncounter({
    ...equipped,
    pendingBoosterPack: null,
  });
}

/**
 * Advances to the next encounter in the gauntlet.
 */
export function advanceToNextEncounter(run: RunStateJSON): RunStateJSON {
  const nextIndex = run.currentEncounterIndex + 1;
  const isComplete = nextIndex >= ENCOUNTER_CATALOG.length;

  const nextRun: RunStateJSON = {
    ...run,
    currentEncounterIndex: nextIndex,
    isRunComplete: isComplete,
    activeBattle: null,
    pendingBoosterPack: null,
    updatedAt: new Date().toISOString(),
  };

  if (isComplete) {
    return nextRun;
  }

  return startCurrentEncounter(nextRun);
}

/**
 * Portable JSON Serialization for LocalStorage / Export / Android / Cross-platform.
 */
export function serializeRun(run: RunStateJSON): string {
  return JSON.stringify(run, null, 2);
}

/**
 * Portable JSON Deserialization.
 */
export function deserializeRun(jsonString: string): RunStateJSON {
  const parsed = JSON.parse(jsonString) as RunStateJSON;
  if (!parsed.runId || !Array.isArray(parsed.squad)) {
    throw new Error('Invalid RunStateJSON format.');
  }
  return parsed;
}
