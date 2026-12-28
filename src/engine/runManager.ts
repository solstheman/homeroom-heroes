import {
  RunStateJSON,
  SquadMember,
  CardDefinition,
  Squad,
  OverworldState,
} from '../models/types';
import {
  HERO_CATALOG,
  ENCOUNTER_CATALOG,
  CARD_CATALOG,
  OVERWORLD_MAP,
  getOverworldNodeById,
  getOverworldNodeByEncounterId,
} from '../data/catalogs';
import { initBattle } from './battleEngine';
import {
  createInitialOverworldState,
  DEFAULT_OVERWORLD_LEADER_ID,
  isTilePassable,
  normalizeOverworldLeaderId,
} from './overworldEngine';

export function createInitialRun(
  leaderKidId: string = DEFAULT_OVERWORLD_LEADER_ID
): RunStateJSON {
  const squad: SquadMember[] = HERO_CATALOG.map((hero) => ({
    kidId: hero.id,
    name: hero.name,
    baseDef: hero.baseDef,
    deck: [...hero.deck],
    activeCardId: hero.defaultCardId,
  }));

  const now = new Date().toISOString();
  return {
    runId: `run_${Date.now()}`,
    currentEncounterIndex: 0,
    squad,
    overworld: createInitialOverworldState(undefined, leaderKidId),
    activeBattle: null,
    pendingBoosterPack: null,
    isRunComplete: false,
    isRunDefeated: false,
    createdAt: now,
    updatedAt: now,
  };
}

export function startEncounterByNodeId(
  run: RunStateJSON,
  nodeId: string
): RunStateJSON {
  const node = getOverworldNodeById(nodeId);
  const encounterIndex = ENCOUNTER_CATALOG.findIndex(
    (e) => e.id === node.encounterId
  );
  if (encounterIndex === -1) {
    throw new Error(
      `Encounter '${node.encounterId}' for node '${nodeId}' not found.`
    );
  }

  const encounter = ENCOUNTER_CATALOG[encounterIndex];
  const battle = initBattle(run.squad, encounter);

  return {
    ...run,
    currentEncounterIndex: encounterIndex,
    overworld: {
      ...run.overworld,
      activeEncounterNodeId: node.id,
    },
    activeBattle: battle,
    pendingBoosterPack: null,
    isRunDefeated: false,
    updatedAt: new Date().toISOString(),
  };
}

export function startCurrentEncounter(run: RunStateJSON): RunStateJSON {
  if (run.overworld.activeEncounterNodeId) {
    return startEncounterByNodeId(run, run.overworld.activeEncounterNodeId);
  }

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
  const matchingNode = getOverworldNodeByEncounterId(encounter.id);
  const battle = initBattle(run.squad, encounter);

  return {
    ...run,
    overworld: {
      ...run.overworld,
      activeEncounterNodeId: matchingNode?.id ?? null,
    },
    activeBattle: battle,
    pendingBoosterPack: null,
    isRunDefeated: false,
    updatedAt: new Date().toISOString(),
  };
}

export function retryCurrentEncounter(run: RunStateJSON): RunStateJSON {
  return startCurrentEncounter({
    ...run,
    isRunDefeated: false,
    pendingBoosterPack: null,
  });
}

export function returnToOverworld(run: RunStateJSON): RunStateJSON {
  return {
    ...run,
    overworld: {
      ...run.overworld,
      activeEncounterNodeId: null,
    },
    activeBattle: null,
    pendingBoosterPack: null,
    isRunDefeated: false,
    updatedAt: new Date().toISOString(),
  };
}

export function updateOverworldState(
  run: RunStateJSON,
  overworld: OverworldState
): RunStateJSON {
  return {
    ...run,
    overworld,
    updatedAt: new Date().toISOString(),
  };
}

export function setOverworldLeader(
  run: RunStateJSON,
  kidId: string
): RunStateJSON {
  return {
    ...run,
    overworld: {
      ...run.overworld,
      leaderKidId: normalizeOverworldLeaderId(kidId),
    },
    updatedAt: new Date().toISOString(),
  };
}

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

export function enterBoosterDraft(run: RunStateJSON): RunStateJSON {
  const activeNode = run.overworld.activeEncounterNodeId
    ? getOverworldNodeById(run.overworld.activeEncounterNodeId)
    : (() => {
        const currentEnc = ENCOUNTER_CATALOG[run.currentEncounterIndex];
        return currentEnc ? getOverworldNodeByEncounterId(currentEnc.id) : null;
      })();

  const defeatedNodeIds =
    activeNode && !run.overworld.defeatedNodeIds.includes(activeNode.id)
      ? [...run.overworld.defeatedNodeIds, activeNode.id]
      : [...run.overworld.defeatedNodeIds];

  const clearCounts: Record<string, number> = {
    ...run.overworld.clearCounts,
  };
  if (activeNode) {
    clearCounts[activeNode.id] = (clearCounts[activeNode.id] ?? 0) + 1;
  }

  const isBossVictory = activeNode
    ? activeNode.isBoss
    : run.currentEncounterIndex >= ENCOUNTER_CATALOG.length - 1;

  if (isBossVictory) {
    return {
      ...run,
      overworld: {
        ...run.overworld,
        defeatedNodeIds,
        clearCounts,
        activeEncounterNodeId: null,
      },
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
    overworld: {
      ...run.overworld,
      defeatedNodeIds,
      clearCounts,
    },
    activeBattle: null,
    pendingBoosterPack: packIds,
    updatedAt: new Date().toISOString(),
  };
}

export function completeDraftAndReturnToOverworld(
  run: RunStateJSON,
  picks: DraftPick[],
  activeCards?: { [kidId: string]: string }
): RunStateJSON {
  const drafted = applyDraft(run, picks);
  const equipped = activeCards
    ? setSquadActiveCards(drafted, activeCards)
    : drafted;
  return returnToOverworld(equipped);
}

export function serializeRun(run: RunStateJSON): string {
  return JSON.stringify(run, null, 2);
}

export function deserializeRun(jsonString: string): RunStateJSON {
  const parsed = JSON.parse(jsonString) as RunStateJSON;
  if (!parsed.runId || !Array.isArray(parsed.squad)) {
    throw new Error('Invalid RunStateJSON format.');
  }
  const overworld = parsed.overworld ?? createInitialOverworldState();
  const safePlayerPosition =
    overworld.playerPosition &&
    isTilePassable(OVERWORLD_MAP, overworld.playerPosition)
      ? overworld.playerPosition
      : { ...OVERWORLD_MAP.startPosition };
  return {
    ...parsed,
    overworld: {
      ...createInitialOverworldState(),
      ...overworld,
      playerPosition: safePlayerPosition,
      leaderKidId: normalizeOverworldLeaderId(overworld.leaderKidId),
      defeatedNodeIds: Array.isArray(overworld.defeatedNodeIds)
        ? overworld.defeatedNodeIds
        : [],
      clearCounts:
        overworld.clearCounts && typeof overworld.clearCounts === 'object'
          ? overworld.clearCounts
          : {},
    },
  };
}
