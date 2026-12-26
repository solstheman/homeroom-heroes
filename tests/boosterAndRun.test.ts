import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, it, expect } from 'vitest';
import {
  createInitialRun,
  startCurrentEncounter,
  startEncounterByNodeId,
  retryCurrentEncounter,
  returnToOverworld,
  generateBoosterPack,
  applyDraft,
  setSquadActiveCards,
  enterBoosterDraft,
  completeDraftAndReturnToOverworld,
  serializeRun,
  deserializeRun,
  DraftPick,
} from '../src/engine/runManager';
import {
  selectRoundCard,
  confirmRoundCardSelections,
  executePlayerAction,
} from '../src/engine/battleEngine';
import {
  CARD_CATALOG,
  HERO_CATALOG,
  ENCOUNTER_CATALOG,
  getCardById,
} from '../src/data/catalogs';
import { SquadModel } from '../src/models/squad';
import { RunStateJSON, Squad, SquadMember } from '../src/models/types';
import { PackDraftScreen } from '../src/components/PackDraftScreen';

const NON_BOSS_CARDS = CARD_CATALOG.filter((c) => !c.isBossOnly);
const BOSS_ONLY_CARD_IDS = new Set(
  CARD_CATALOG.filter((c) => c.isBossOnly).map((c) => c.id)
);

function buildMidTurnRun(): RunStateJSON {
  const run = startCurrentEncounter(createInitialRun());
  const battle = run.activeBattle!;
  const preparedSlots = battle.playerSlots.map((slot) => {
    if (slot.kidId === 'leo') {
      return {
        ...slot,
        drawnCardIds: ['strike_vanguard', 'hallway_tackle'],
      };
    }
    if (slot.kidId === 'maya') {
      return {
        ...slot,
        drawnCardIds: ['lunch_tray_guard', 'binder_bash'],
      };
    }
    return {
      ...slot,
      drawnCardIds: ['distraction_glare', 'tripwire'],
    };
  });

  let state = { ...battle, playerSlots: preparedSlots };
  state = selectRoundCard(state, 'leo', 'strike_vanguard');
  state = selectRoundCard(state, 'maya', 'lunch_tray_guard');
  state = selectRoundCard(state, 'sam', 'distraction_glare');
  state = confirmRoundCardSelections(state);
  state = executePlayerAction(state, 'leo', 0);
  state = executePlayerAction(state, 'maya', 0);

  return {
    ...run,
    activeBattle: state,
  };
}

describe('createInitialRun', () => {
  it('initializes 3 starter heroes with 6-card starter decks, baseDef, and activeCardId', () => {
    const run = createInitialRun();

    expect(run.runId).toMatch(/^run_\d+$/);
    expect(run.currentEncounterIndex).toBe(0);
    expect(run.isRunComplete).toBe(false);
    expect(run.isRunDefeated).toBe(false);
    expect(run.pendingBoosterPack).toBeNull();
    expect(Date.parse(run.createdAt)).not.toBeNaN();
    expect(Date.parse(run.updatedAt)).not.toBeNaN();

    expect(run.squad).toHaveLength(HERO_CATALOG.length);
    expect(run.squad.map((m) => m.kidId)).toEqual(['leo', 'maya', 'sam']);

    for (let i = 0; i < HERO_CATALOG.length; i++) {
      const hero = HERO_CATALOG[i];
      const member = run.squad[i];
      expect(member.kidId).toBe(hero.id);
      expect(member.name).toBe(hero.name);
      expect(member.baseDef).toBe(hero.baseDef);
      expect(member.activeCardId).toBe(hero.defaultCardId);
      expect(member.deck).toEqual(hero.deck);
      expect(member.deck).toHaveLength(6);
      expect(member.deck).not.toBe(hero.deck);
    }
  });

  it('starts on the overworld with no active battle until an encounter is challenged', () => {
    const run = createInitialRun();

    expect(run.activeBattle).toBeNull();
    expect(run.overworld.mapId).toBe('westbrook_middle');
    expect(run.overworld.defeatedNodeIds).toEqual([]);
    expect(run.overworld.activeEncounterNodeId).toBeNull();

    const started = startCurrentEncounter(run);
    expect(started.activeBattle).not.toBeNull();
    expect(started.activeBattle!.phase).toBe('CARD_PICK');
    expect(started.activeBattle!.round).toBe(1);
    expect(started.activeBattle!.winner).toBeNull();
    expect(started.activeBattle!.playerSlots).toHaveLength(3);
    expect(started.activeBattle!.enemySlots).toHaveLength(
      ENCOUNTER_CATALOG[0].enemies.length
    );
    expect(started.activeBattle!.enemySlots.map((e) => e.kidId)).toEqual(
      ENCOUNTER_CATALOG[0].enemies.map((e) => e.kidId)
    );
  });
});

describe('generateBoosterPack', () => {
  it('accepts SquadMember[] and produces 3 unique non-boss unowned cards per member', () => {
    const run = createInitialRun();
    const ownedIds = new Set(run.squad.flatMap((m) => m.deck));

    for (let trial = 0; trial < 10; trial++) {
      const pack = generateBoosterPack(run.squad);
      expect(Object.keys(pack).sort()).toEqual(['leo', 'maya', 'sam']);

      for (const member of run.squad) {
        const options = pack[member.kidId];
        expect(options).toHaveLength(3);
        const ids = options.map((c) => c.id);
        expect(new Set(ids).size).toBe(3);

        for (const card of options) {
          expect(card).toBeDefined();
          expect(card.isBossOnly).not.toBe(true);
          expect(BOSS_ONLY_CARD_IDS.has(card.id)).toBe(false);
          expect(ownedIds.has(card.id)).toBe(false);
        }
      }
    }
  });

  it('accepts SquadModel and excludes all boss-only and owned cards', () => {
    const squadModel = new SquadModel(HERO_CATALOG);
    const ownedIds = new Set(squadModel.allCards);

    const pack = generateBoosterPack(squadModel);
    expect(Object.keys(pack).sort()).toEqual(['leo', 'maya', 'sam']);

    for (const member of squadModel.squadMembers) {
      const options = pack[member.kidId];
      expect(options).toHaveLength(3);
      expect(new Set(options.map((c) => c.id)).size).toBe(3);
      for (const card of options) {
        expect(BOSS_ONLY_CARD_IDS.has(card.id)).toBe(false);
        expect(ownedIds.has(card.id)).toBe(false);
      }
    }
  });

  it('uses Squad.allCards exclusions when a Squad object supplies extra owned cards', () => {
    const baseSquad = new SquadModel(HERO_CATALOG);
    const remainingIds = NON_BOSS_CARDS.map((c) => c.id).slice(0, -2);
    const expectedIds = new Set(NON_BOSS_CARDS.map((c) => c.id).slice(-2));
    const customSquad: Squad = {
      squadMembers: baseSquad.squadMembers,
      allCards: remainingIds,
    };

    const pack = generateBoosterPack(customSquad);
    for (const member of customSquad.squadMembers) {
      const options = pack[member.kidId];
      expect(options).toHaveLength(2);
      expect(new Set(options.map((c) => c.id))).toEqual(expectedIds);
    }
  });

  it('returns only available cards without duplicates or undefined when fewer than 3 candidates remain', () => {
    const allNonBossIds = NON_BOSS_CARDS.map((c) => c.id);
    const ownedExceptTwo = allNonBossIds.slice(0, allNonBossIds.length - 2);
    const expectedTwo = new Set(allNonBossIds.slice(allNonBossIds.length - 2));

    const squadTwoLeft: SquadMember[] = [
      {
        kidId: 'leo',
        name: 'Leo',
        deck: ownedExceptTwo,
        activeCardId: ownedExceptTwo[0],
      },
      {
        kidId: 'maya',
        name: 'Maya',
        deck: [],
        activeCardId: 'shield_wall',
      },
    ];

    const packTwo = generateBoosterPack(squadTwoLeft);
    for (const kidId of ['leo', 'maya']) {
      expect(packTwo[kidId]).toHaveLength(2);
      expect(packTwo[kidId].every((c) => c !== undefined)).toBe(true);
      expect(new Set(packTwo[kidId].map((c) => c.id))).toEqual(expectedTwo);
    }

    const ownedExceptOne = allNonBossIds.slice(0, allNonBossIds.length - 1);
    const expectedOne = allNonBossIds[allNonBossIds.length - 1];
    const squadOneLeft: SquadMember[] = [
      {
        kidId: 'leo',
        name: 'Leo',
        deck: ownedExceptOne,
        activeCardId: ownedExceptOne[0],
      },
    ];

    const packOne = generateBoosterPack(squadOneLeft);
    expect(packOne.leo).toHaveLength(1);
    expect(packOne.leo[0].id).toBe(expectedOne);
  });

  it('returns empty arrays when 0 non-boss candidate cards remain', () => {
    const allNonBossIds = NON_BOSS_CARDS.map((c) => c.id);
    const exhaustedSquad: SquadMember[] = [
      {
        kidId: 'leo',
        name: 'Leo',
        deck: allNonBossIds,
        activeCardId: allNonBossIds[0],
      },
      {
        kidId: 'maya',
        name: 'Maya',
        deck: [],
        activeCardId: 'shield_wall',
      },
      {
        kidId: 'sam',
        name: 'Sam',
        deck: [],
        activeCardId: 'distraction_glare',
      },
    ];

    const pack = generateBoosterPack(exhaustedSquad);
    expect(pack).toEqual({
      leo: [],
      maya: [],
      sam: [],
    });
  });

  it('returns an empty record for an empty squad', () => {
    expect(generateBoosterPack([])).toEqual({});
    expect(generateBoosterPack(new SquadModel([]))).toEqual({});
  });
});

describe('applyDraft', () => {
  it('replaces replacedCardId with newCardId, preserves 6-card deck size, and leaves other kids untouched', () => {
    const run = createInitialRun();
    const originalMayaDeck = [...run.squad[1].deck];
    const originalSamDeck = [...run.squad[2].deck];

    const updated = applyDraft(run, [
      {
        kidId: 'leo',
        replacedCardId: 'quick_jab',
        newCardId: 'slap_bracelet',
      },
    ]);

    const leo = updated.squad.find((m) => m.kidId === 'leo')!;
    const maya = updated.squad.find((m) => m.kidId === 'maya')!;
    const sam = updated.squad.find((m) => m.kidId === 'sam')!;

    expect(leo.deck).toHaveLength(6);
    expect(leo.deck).toContain('slap_bracelet');
    expect(leo.deck).not.toContain('quick_jab');
    expect(leo.activeCardId).toBe('strike_vanguard');
    expect(maya.deck).toEqual(originalMayaDeck);
    expect(sam.deck).toEqual(originalSamDeck);
  });

  it('updates activeCardId when replacedCardId equals activeCardId', () => {
    const run = createInitialRun();
    const leoBefore = run.squad.find((m) => m.kidId === 'leo')!;
    expect(leoBefore.activeCardId).toBe('strike_vanguard');

    const updated = applyDraft(run, [
      {
        kidId: 'leo',
        replacedCardId: 'strike_vanguard',
        newCardId: 'walkman_blast',
      },
    ]);

    const leoAfter = updated.squad.find((m) => m.kidId === 'leo')!;
    expect(leoAfter.deck).toHaveLength(6);
    expect(leoAfter.deck).toContain('walkman_blast');
    expect(leoAfter.deck).not.toContain('strike_vanguard');
    expect(leoAfter.activeCardId).toBe('walkman_blast');
  });

  it('keeps activeCardId unchanged when a non-active card is replaced', () => {
    const run = createInitialRun();

    const updated = applyDraft(run, [
      {
        kidId: 'maya',
        replacedCardId: 'focus_lens',
        newCardId: 'gym_mat_barricade',
      },
    ]);

    const maya = updated.squad.find((m) => m.kidId === 'maya')!;
    expect(maya.deck).toContain('gym_mat_barricade');
    expect(maya.deck).not.toContain('focus_lens');
    expect(maya.activeCardId).toBe('shield_wall');
  });

  it('handles empty picks (all skipped) and partial picks (1-2 kids)', () => {
    const run = createInitialRun();

    const skipped = applyDraft(run, []);
    expect(skipped.squad).toEqual(run.squad);

    const partialPicks: DraftPick[] = [
      { kidId: 'leo', replacedCardId: 'pocket_sand', newCardId: 'dodgeball_curve' },
      { kidId: 'sam', replacedCardId: 'distraction_glare', newCardId: 'pass_note' },
    ];
    const partial = applyDraft(run, partialPicks);

    expect(partial.squad[0].deck).toContain('dodgeball_curve');
    expect(partial.squad[0].deck).not.toContain('pocket_sand');
    expect(partial.squad[0].activeCardId).toBe('strike_vanguard');
    expect(partial.squad[1]).toEqual(run.squad[1]);
    expect(partial.squad[2].deck).toContain('pass_note');
    expect(partial.squad[2].deck).not.toContain('distraction_glare');
    expect(partial.squad[2].activeCardId).toBe('pass_note');
  });

  it('safely ignores unknown kidId and missing replacedCardId', () => {
    const run = createInitialRun();

    const withUnknownKid = applyDraft(run, [
      {
        kidId: 'nonexistent_kid',
        replacedCardId: 'strike_vanguard',
        newCardId: 'slap_bracelet',
      },
    ]);
    expect(withUnknownKid.squad).toEqual(run.squad);

    const withMissingCard = applyDraft(run, [
      {
        kidId: 'leo',
        replacedCardId: 'not_in_leos_deck',
        newCardId: 'slap_bracelet',
      },
    ]);
    const leo = withMissingCard.squad.find((m) => m.kidId === 'leo')!;
    expect(leo.deck).toEqual(run.squad[0].deck);
    expect(leo.activeCardId).toBe(run.squad[0].activeCardId);
  });

  it('does not mutate the input run or squad decks', () => {
    const run = createInitialRun();
    const snapshot = JSON.stringify(run);

    const updated = applyDraft(run, [
      {
        kidId: 'leo',
        replacedCardId: 'strike_vanguard',
        newCardId: 'walkman_blast',
      },
      {
        kidId: 'maya',
        replacedCardId: 'binder_bash',
        newCardId: 'bubble_wrap_armor',
      },
    ]);

    expect(JSON.stringify(run)).toBe(snapshot);
    expect(updated).not.toBe(run);
    expect(updated.squad).not.toBe(run.squad);
    expect(updated.squad[0].deck).not.toBe(run.squad[0].deck);
  });
});

describe('setSquadActiveCards', () => {
  it('updates activeCardId for owned cards and ignores unowned cards', () => {
    const run = createInitialRun();

    const updated = setSquadActiveCards(run, {
      leo: 'hallway_tackle',
      maya: 'strike_vanguard',
      sam: 'vp_detention',
    });

    expect(updated.squad.find((m) => m.kidId === 'leo')!.activeCardId).toBe(
      'hallway_tackle'
    );
    expect(updated.squad.find((m) => m.kidId === 'maya')!.activeCardId).toBe(
      'shield_wall'
    );
    expect(updated.squad.find((m) => m.kidId === 'sam')!.activeCardId).toBe(
      'distraction_glare'
    );
  });

  it('supports partial kid maps, empty maps, and unknown kidIds without mutating input', () => {
    const run = createInitialRun();
    const beforeSnapshot = JSON.stringify(run);

    const partial = setSquadActiveCards(run, {
      sam: 'smoke_bomb',
      ghost: 'quick_jab',
    });

    expect(partial.squad.find((m) => m.kidId === 'leo')!.activeCardId).toBe(
      'strike_vanguard'
    );
    expect(partial.squad.find((m) => m.kidId === 'maya')!.activeCardId).toBe(
      'shield_wall'
    );
    expect(partial.squad.find((m) => m.kidId === 'sam')!.activeCardId).toBe(
      'smoke_bomb'
    );

    const empty = setSquadActiveCards(run, {});
    expect(empty.squad).toEqual(run.squad);
    expect(JSON.stringify(run)).toBe(beforeSnapshot);
  });
});

describe('enterBoosterDraft', () => {
  it('clears activeBattle and sets 3 non-boss unowned card IDs per hero for Stages 1-3', () => {
    for (const stageIndex of [0, 1, 2]) {
      const base = startCurrentEncounter({
        ...createInitialRun(),
        currentEncounterIndex: stageIndex,
      });
      const ownedIds = new Set(base.squad.flatMap((m) => m.deck));

      const draftRun = enterBoosterDraft(base);

      expect(draftRun.currentEncounterIndex).toBe(stageIndex);
      expect(draftRun.isRunComplete).toBe(false);
      expect(draftRun.activeBattle).toBeNull();
      expect(draftRun.pendingBoosterPack).not.toBeNull();

      const pack = draftRun.pendingBoosterPack!;
      expect(Object.keys(pack).sort()).toEqual(['leo', 'maya', 'sam']);

      for (const kidId of ['leo', 'maya', 'sam']) {
        const cardIds = pack[kidId];
        expect(cardIds).toHaveLength(3);
        expect(new Set(cardIds).size).toBe(3);
        for (const id of cardIds) {
          expect(BOSS_ONLY_CARD_IDS.has(id)).toBe(false);
          expect(ownedIds.has(id)).toBe(false);
          expect(getCardById(id)).toBeDefined();
        }
      }
    }
  });

  it('marks run complete on Final Boss, records clear, and clears battle and booster pack', () => {
    const stage4Run = startEncounterByNodeId(
      createInitialRun(),
      'node_administration'
    );
    expect(stage4Run.activeBattle).not.toBeNull();

    const completed = enterBoosterDraft(stage4Run);

    expect(completed.isRunComplete).toBe(true);
    expect(completed.overworld.defeatedNodeIds).toContain('node_administration');
    expect(completed.overworld.clearCounts.node_administration).toBe(1);
    expect(completed.activeBattle).toBeNull();
    expect(completed.pendingBoosterPack).toBeNull();
  });
});

describe('completeDraftAndReturnToOverworld', () => {
  it('applies picks and optional activeCards, clears pendingBoosterPack, and returns to overworld with upgraded decks', () => {
    const draftRun = enterBoosterDraft(
      startEncounterByNodeId(createInitialRun(), 'node_hallway_patrol')
    );
    const leoOffer = draftRun.pendingBoosterPack!.leo[0];
    const mayaOffer = draftRun.pendingBoosterPack!.maya[0];

    const picks: DraftPick[] = [
      {
        kidId: 'leo',
        replacedCardId: 'quick_jab',
        newCardId: leoOffer,
      },
      {
        kidId: 'maya',
        replacedCardId: 'focus_lens',
        newCardId: mayaOffer,
      },
    ];

    const nextRun = completeDraftAndReturnToOverworld(draftRun, picks, {
      leo: leoOffer,
      sam: 'underdog_spirit',
    });

    expect(nextRun.pendingBoosterPack).toBeNull();
    expect(nextRun.isRunComplete).toBe(false);
    expect(nextRun.isRunDefeated).toBe(false);
    expect(nextRun.activeBattle).toBeNull();
    expect(nextRun.overworld.activeEncounterNodeId).toBeNull();
    expect(nextRun.overworld.defeatedNodeIds).toContain('node_hallway_patrol');

    const leo = nextRun.squad.find((m) => m.kidId === 'leo')!;
    const maya = nextRun.squad.find((m) => m.kidId === 'maya')!;
    const sam = nextRun.squad.find((m) => m.kidId === 'sam')!;
    expect(leo.deck).toContain(leoOffer);
    expect(leo.deck).not.toContain('quick_jab');
    expect(leo.activeCardId).toBe(leoOffer);
    expect(maya.deck).toContain(mayaOffer);
    expect(maya.deck).not.toContain('focus_lens');
    expect(sam.activeCardId).toBe('underdog_spirit');

    const launched = startEncounterByNodeId(nextRun, 'node_math_olympians');
    expect(launched.activeBattle).not.toBeNull();
    expect(launched.activeBattle!.phase).toBe('CARD_PICK');
    expect(launched.activeBattle!.enemySlots.map((e) => e.kidId)).toEqual(
      ENCOUNTER_CATALOG[1].enemies.map((e) => e.kidId)
    );
    expect(launched.activeBattle!.playerSlots[0].deck).toEqual(leo.deck);
    expect(launched.activeBattle!.playerSlots[1].deck).toEqual(maya.deck);
  });

  it('returns to overworld cleanly when all picks are skipped', () => {
    const draftRun = enterBoosterDraft(
      startEncounterByNodeId(createInitialRun(), 'node_hallway_patrol')
    );
    const decksBefore = draftRun.squad.map((m) => [...m.deck]);

    const nextRun = completeDraftAndReturnToOverworld(draftRun, []);

    expect(nextRun.pendingBoosterPack).toBeNull();
    expect(nextRun.isRunComplete).toBe(false);
    expect(nextRun.activeBattle).toBeNull();
    expect(nextRun.squad.map((m) => m.deck)).toEqual(decksBefore);
  });

  it('progresses cleanly across campus cliques and completes when the boss node is defeated', () => {
    const cliqueNodes = [
      'node_hallway_patrol',
      'node_math_olympians',
      'node_school_bullies',
    ];
    let run = createInitialRun();

    for (let i = 0; i < cliqueNodes.length; i++) {
      run = startEncounterByNodeId(run, cliqueNodes[i]);
      expect(run.isRunComplete).toBe(false);
      expect(run.activeBattle).not.toBeNull();

      const drafted = enterBoosterDraft(run);
      expect(drafted.pendingBoosterPack).not.toBeNull();
      const leoCard = drafted.pendingBoosterPack!.leo[0];

      run = completeDraftAndReturnToOverworld(drafted, [
        {
          kidId: 'leo',
          replacedCardId: drafted.squad[0].deck[i],
          newCardId: leoCard,
        },
      ]);
      expect(run.activeBattle).toBeNull();
    }

    run = startEncounterByNodeId(run, 'node_administration');
    expect(run.activeBattle!.enemySlots.map((e) => e.kidId)).toEqual(
      ENCOUNTER_CATALOG[3].enemies.map((e) => e.kidId)
    );

    const finished = enterBoosterDraft(run);
    expect(finished.isRunComplete).toBe(true);
    expect(finished.activeBattle).toBeNull();
    expect(finished.pendingBoosterPack).toBeNull();
    expect(finished.overworld.defeatedNodeIds).toHaveLength(4);
  });
});

describe('startCurrentEncounter, returnToOverworld & retryCurrentEncounter', () => {
  it('completes the run cleanly when startCurrentEncounter receives an out-of-bounds index', () => {
    const base = createInitialRun();

    const atLimit = startCurrentEncounter({
      ...base,
      currentEncounterIndex: ENCOUNTER_CATALOG.length,
      pendingBoosterPack: { leo: ['slap_bracelet'] },
    });
    expect(atLimit.isRunComplete).toBe(true);
    expect(atLimit.activeBattle).toBeNull();
    expect(atLimit.pendingBoosterPack).toBeNull();

    const farBeyond = startCurrentEncounter({
      ...base,
      currentEncounterIndex: 99,
    });
    expect(farBeyond.isRunComplete).toBe(true);
    expect(farBeyond.activeBattle).toBeNull();
    expect(farBeyond.pendingBoosterPack).toBeNull();
  });

  it('returnToOverworld exits an active battle while preserving decks and overworld progress', () => {
    const inBattle = startEncounterByNodeId(
      createInitialRun(),
      'node_math_olympians'
    );
    expect(inBattle.activeBattle).not.toBeNull();

    const backOnCampus = returnToOverworld(inBattle);
    expect(backOnCampus.activeBattle).toBeNull();
    expect(backOnCampus.pendingBoosterPack).toBeNull();
    expect(backOnCampus.isRunDefeated).toBe(false);
    expect(backOnCampus.overworld.activeEncounterNodeId).toBeNull();
    expect(backOnCampus.squad).toEqual(inBattle.squad);
  });

  it('retryCurrentEncounter resets HP, round, and defeat flags while preserving active node and drafted decks', () => {
    const draftRun = enterBoosterDraft(
      startEncounterByNodeId(createInitialRun(), 'node_hallway_patrol')
    );
    const leoNewCard = draftRun.pendingBoosterPack!.leo[0];
    const campusRun = completeDraftAndReturnToOverworld(
      draftRun,
      [
        {
          kidId: 'leo',
          replacedCardId: 'quick_jab',
          newCardId: leoNewCard,
        },
      ],
      { leo: leoNewCard }
    );
    const stage2Run = startEncounterByNodeId(campusRun, 'node_math_olympians');

    const defeatedRun: RunStateJSON = {
      ...stage2Run,
      isRunDefeated: true,
      pendingBoosterPack: { leo: ['slap_bracelet'] },
      activeBattle: {
        ...stage2Run.activeBattle!,
        round: 4,
        phase: 'RESOLUTION',
        winner: 'ENEMY',
        playerSlots: stage2Run.activeBattle!.playerSlots.map((s) => ({
          ...s,
          currentHp: 0,
          isKnockedOut: true,
          shieldTokens: 2,
        })),
        enemySlots: stage2Run.activeBattle!.enemySlots.map((e) => ({
          ...e,
          currentHp: 1,
        })),
      },
    };

    const retried = retryCurrentEncounter(defeatedRun);

    expect(retried.currentEncounterIndex).toBe(1);
    expect(retried.isRunDefeated).toBe(false);
    expect(retried.isRunComplete).toBe(false);
    expect(retried.pendingBoosterPack).toBeNull();
    expect(retried.squad[0].deck).toContain(leoNewCard);
    expect(retried.squad[0].deck).not.toContain('quick_jab');
    expect(retried.squad[0].activeCardId).toBe(leoNewCard);

    const battle = retried.activeBattle!;
    expect(battle).not.toBeNull();
    expect(battle.round).toBe(1);
    expect(battle.phase).toBe('CARD_PICK');
    expect(battle.winner).toBeNull();
    expect(battle.enemySlots.map((e) => e.kidId)).toEqual(
      ENCOUNTER_CATALOG[1].enemies.map((e) => e.kidId)
    );

    for (const slot of battle.playerSlots) {
      expect(slot.currentHp).toBe(slot.baseDef);
      expect(slot.isKnockedOut).toBe(false);
      expect(slot.shieldTokens).toBe(0);
    }
    for (const enemy of battle.enemySlots) {
      expect(enemy.currentHp).toBe(enemy.baseDef);
      expect(enemy.isKnockedOut).toBe(false);
    }
    expect(battle.playerSlots[0].deck).toContain(leoNewCard);
  });
});

describe('serializeRun & deserializeRun', () => {
  it('preserves full state integrity across overworld and CARD_PICK', () => {
    const campusRun = createInitialRun();
    expect(deserializeRun(serializeRun(campusRun))).toEqual(campusRun);

    const battleRun = startCurrentEncounter(campusRun);
    const json = serializeRun(battleRun);
    const restored = deserializeRun(json);

    expect(restored).toEqual(battleRun);
    expect(restored.activeBattle!.phase).toBe('CARD_PICK');
  });

  it('preserves full state integrity mid-PLAYER_TURN including damage, shields, and roundHistory', () => {
    const midTurnRun = buildMidTurnRun();
    const battle = midTurnRun.activeBattle!;

    expect(battle.phase).toBe('PLAYER_TURN');
    expect(battle.playerActionsTaken).toBe(2);
    expect(battle.enemySlots[0].currentHp).toBeLessThan(
      battle.enemySlots[0].baseDef
    );
    expect(battle.playerSlots[0].shieldTokens).toBeGreaterThan(0);
    expect(battle.roundHistory.length).toBe(2);

    const json = serializeRun(midTurnRun);
    const restored = deserializeRun(json);

    expect(restored).toEqual(midTurnRun);
    expect(restored.activeBattle!.phase).toBe('PLAYER_TURN');
    expect(restored.activeBattle!.enemySlots[0].currentHp).toBe(
      battle.enemySlots[0].currentHp
    );
    expect(restored.activeBattle!.playerSlots[0].shieldTokens).toBe(
      battle.playerSlots[0].shieldTokens
    );
    expect(restored.activeBattle!.roundHistory).toEqual(battle.roundHistory);
  });

  it('preserves full state integrity across pendingBoosterPack and isRunComplete states', () => {
    const draftRun = enterBoosterDraft(createInitialRun());
    expect(deserializeRun(serializeRun(draftRun))).toEqual(draftRun);
    expect(deserializeRun(serializeRun(draftRun)).pendingBoosterPack).toEqual(
      draftRun.pendingBoosterPack
    );

    const completeRun = enterBoosterDraft({
      ...createInitialRun(),
      currentEncounterIndex: ENCOUNTER_CATALOG.length - 1,
    });
    const restoredComplete = deserializeRun(serializeRun(completeRun));
    expect(restoredComplete).toEqual(completeRun);
    expect(restoredComplete.isRunComplete).toBe(true);
    expect(restoredComplete.activeBattle).toBeNull();
  });

  it('throws on invalid JSON, missing runId, or non-array squad', () => {
    expect(() => deserializeRun('{invalid json')).toThrow();
    expect(() => deserializeRun('')).toThrow();
    expect(() => deserializeRun('null')).toThrow();
    expect(() =>
      deserializeRun(JSON.stringify({ squad: [] }))
    ).toThrow('Invalid RunStateJSON format.');
    expect(() =>
      deserializeRun(JSON.stringify({ runId: '', squad: [] }))
    ).toThrow('Invalid RunStateJSON format.');
    expect(() =>
      deserializeRun(JSON.stringify({ runId: 'run_1', squad: null }))
    ).toThrow('Invalid RunStateJSON format.');
    expect(() =>
      deserializeRun(JSON.stringify({ runId: 'run_1', squad: {} }))
    ).toThrow('Invalid RunStateJSON format.');
    expect(() =>
      deserializeRun(JSON.stringify({ runId: 'run_1' }))
    ).toThrow('Invalid RunStateJSON format.');
  });
});

describe('PackDraftScreen — SSR Rendering', () => {
  it('renders stage info, all 3 kid tabs, booster pack section, active kid 6-card deck, and SKIP button', () => {
    const draftRun = enterBoosterDraft(createInitialRun());
    const nextEncounter = ENCOUNTER_CATALOG[1];
    const boosterPackIds = draftRun.pendingBoosterPack!;

    const html = renderToStaticMarkup(
      React.createElement(PackDraftScreen, {
        squad: draftRun.squad,
        boosterPackIds,
        nextEncounter,
        onCompleteDraft: () => {},
        onOpenSettings: () => {},
      })
    );

    expect(html).toContain('Booster Pack');
    expect(html).toContain(`Stage ${nextEncounter.stage}`);
    expect(html).toContain(nextEncounter.name);
    expect(html).toContain('Upgrade Your Squad (0/3)');

    for (const member of draftRun.squad) {
      expect(html).toContain(member.name);
    }

    expect(html).toContain('Booster Pack (Leo)');
    for (const cardId of boosterPackIds.leo) {
      expect(html).toContain(getCardById(cardId).name);
    }

    expect(html).toContain('Leo&#x27;s Deck');
    expect(html).toContain('8 DEF');
    for (const deckCardId of draftRun.squad[0].deck) {
      expect(html).toContain(getCardById(deckCardId).name);
    }

    expect(html).toContain('variant-skip');
    expect(html).toContain('>SKIP<');
  });

  it('renders cleanly when booster pack options are empty for all squad members', () => {
    const run = createInitialRun();
    const html = renderToStaticMarkup(
      React.createElement(PackDraftScreen, {
        squad: run.squad,
        boosterPackIds: { leo: [], maya: [], sam: [] },
        nextEncounter: ENCOUNTER_CATALOG[2],
        onCompleteDraft: () => {},
        onOpenSettings: () => {},
      })
    );

    expect(html).toContain('Stage 3');
    expect(html).toContain(ENCOUNTER_CATALOG[2].name);
    expect(html).toContain('>SKIP<');
  });
});
