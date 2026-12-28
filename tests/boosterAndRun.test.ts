import { describe, it, expect } from 'vitest';
import {
  createInitialRun,
  startCurrentEncounter,
  startEncounterByNodeId,
  retryCurrentEncounter,
  returnToOverworld,
  generateBoosterPack,
  applyDraft,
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
import { RunStateJSON, SquadMember } from '../src/models/types';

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
  it('initializes 3 starter heroes with cloned 6-card decks on the overworld', () => {
    const run = createInitialRun();

    expect(run.runId).toMatch(/^run_\d+$/);
    expect(run.currentEncounterIndex).toBe(0);
    expect(run.isRunComplete).toBe(false);
    expect(run.isRunDefeated).toBe(false);
    expect(run.pendingBoosterPack).toBeNull();
    expect(run.activeBattle).toBeNull();
    expect(run.overworld.mapId).toBe('westbrook_middle');
    expect(run.overworld.defeatedNodeIds).toEqual([]);
    expect(run.overworld.activeEncounterNodeId).toBeNull();
    expect(Date.parse(run.createdAt)).not.toBeNaN();

    expect(run.squad).toHaveLength(HERO_CATALOG.length);
    for (let i = 0; i < HERO_CATALOG.length; i++) {
      const hero = HERO_CATALOG[i];
      const member = run.squad[i];
      expect(member.kidId).toBe(hero.id);
      expect(member.baseDef).toBe(hero.baseDef);
      expect(member.activeCardId).toBe(hero.defaultCardId);
      expect(member.deck).toEqual(hero.deck);
      expect(member.deck).not.toBe(hero.deck);
    }

    const started = startCurrentEncounter(run);
    expect(started.activeBattle).not.toBeNull();
    expect(started.activeBattle!.phase).toBe('CARD_PICK');
    expect(started.activeBattle!.enemySlots.map((e) => e.kidId)).toEqual(
      ENCOUNTER_CATALOG[0].enemies.map((e) => e.kidId)
    );
  });
});

describe('generateBoosterPack', () => {
  it('produces 3 unique non-boss unowned cards per squad member', () => {
    const run = createInitialRun();
    const ownedIds = new Set(run.squad.flatMap((m) => m.deck));

    for (let trial = 0; trial < 10; trial++) {
      const pack = generateBoosterPack(run.squad);
      expect(Object.keys(pack).sort()).toEqual(['leo', 'maya', 'sam']);

      for (const member of run.squad) {
        const options = pack[member.kidId];
        expect(options).toHaveLength(3);
        expect(new Set(options.map((c) => c.id)).size).toBe(3);

        for (const card of options) {
          expect(BOSS_ONLY_CARD_IDS.has(card.id)).toBe(false);
          expect(ownedIds.has(card.id)).toBe(false);
        }
      }
    }
  });

  it('handles 2, 1, and 0 remaining non-boss candidates and empty squads without duplicates', () => {
    const allNonBossIds = NON_BOSS_CARDS.map((c) => c.id);

    const ownedExceptTwo = allNonBossIds.slice(0, allNonBossIds.length - 2);
    const expectedTwo = new Set(allNonBossIds.slice(allNonBossIds.length - 2));
    const packTwo = generateBoosterPack([
      { kidId: 'leo', name: 'Leo', deck: ownedExceptTwo, activeCardId: ownedExceptTwo[0] },
      { kidId: 'maya', name: 'Maya', deck: [], activeCardId: 'shield_wall' },
    ]);
    for (const kidId of ['leo', 'maya']) {
      expect(packTwo[kidId]).toHaveLength(2);
      expect(new Set(packTwo[kidId].map((c) => c.id))).toEqual(expectedTwo);
    }

    const ownedExceptOne = allNonBossIds.slice(0, allNonBossIds.length - 1);
    const packOne = generateBoosterPack([
      { kidId: 'leo', name: 'Leo', deck: ownedExceptOne, activeCardId: ownedExceptOne[0] },
    ]);
    expect(packOne.leo).toHaveLength(1);
    expect(packOne.leo[0].id).toBe(allNonBossIds[allNonBossIds.length - 1]);

    const exhaustedSquad: SquadMember[] = [
      { kidId: 'leo', name: 'Leo', deck: allNonBossIds, activeCardId: allNonBossIds[0] },
      { kidId: 'maya', name: 'Maya', deck: [], activeCardId: 'shield_wall' },
    ];
    expect(generateBoosterPack(exhaustedSquad)).toEqual({ leo: [], maya: [] });
    expect(generateBoosterPack([])).toEqual({});
  });
});

describe('applyDraft', () => {
  it('replaces cards without mutating input, updates activeCardId only when replaced, and preserves other decks', () => {
    const run = createInitialRun();
    const snapshot = JSON.stringify(run);

    const updated = applyDraft(run, [
      { kidId: 'leo', replacedCardId: 'strike_vanguard', newCardId: 'walkman_blast' },
      { kidId: 'maya', replacedCardId: 'focus_lens', newCardId: 'gym_mat_barricade' },
    ]);

    expect(JSON.stringify(run)).toBe(snapshot);
    expect(updated.squad[0].deck).toHaveLength(6);
    expect(updated.squad[0].deck).toContain('walkman_blast');
    expect(updated.squad[0].deck).not.toContain('strike_vanguard');
    expect(updated.squad[0].activeCardId).toBe('walkman_blast');

    expect(updated.squad[1].deck).toContain('gym_mat_barricade');
    expect(updated.squad[1].deck).not.toContain('focus_lens');
    expect(updated.squad[1].activeCardId).toBe('shield_wall');

    expect(updated.squad[2].deck).toEqual(run.squad[2].deck);
  });

  it('handles empty picks, unknown kidIds, and missing replacedCardIds safely', () => {
    const run = createInitialRun();

    expect(applyDraft(run, []).squad).toEqual(run.squad);
    expect(
      applyDraft(run, [
        { kidId: 'nonexistent_kid', replacedCardId: 'strike_vanguard', newCardId: 'slap_bracelet' },
        { kidId: 'leo', replacedCardId: 'not_in_leos_deck', newCardId: 'slap_bracelet' },
      ]).squad
    ).toEqual(run.squad);
  });
});

describe('enterBoosterDraft & completeDraftAndReturnToOverworld', () => {
  it('generates 3 valid non-boss unowned card IDs per hero for non-boss stages and completes run on Final Boss', () => {
    for (const stageIndex of [0, 1, 2]) {
      const base = startCurrentEncounter({
        ...createInitialRun(),
        currentEncounterIndex: stageIndex,
      });
      const ownedIds = new Set(base.squad.flatMap((m) => m.deck));
      const draftRun = enterBoosterDraft(base);

      expect(draftRun.isRunComplete).toBe(false);
      expect(draftRun.activeBattle).toBeNull();
      expect(draftRun.pendingBoosterPack).not.toBeNull();

      for (const kidId of ['leo', 'maya', 'sam']) {
        const cardIds = draftRun.pendingBoosterPack![kidId];
        expect(cardIds).toHaveLength(3);
        expect(new Set(cardIds).size).toBe(3);
        for (const id of cardIds) {
          expect(BOSS_ONLY_CARD_IDS.has(id)).toBe(false);
          expect(ownedIds.has(id)).toBe(false);
          expect(getCardById(id)).toBeDefined();
        }
      }
    }

    const stage4Run = startEncounterByNodeId(createInitialRun(), 'node_administration');
    const completed = enterBoosterDraft(stage4Run);
    expect(completed.isRunComplete).toBe(true);
    expect(completed.overworld.defeatedNodeIds).toContain('node_administration');
    expect(completed.overworld.clearCounts.node_administration).toBe(1);
    expect(completed.activeBattle).toBeNull();
    expect(completed.pendingBoosterPack).toBeNull();
  });

  it('applies picks, clears pendingBoosterPack, carries upgraded decks into next encounter, and handles full campus run', () => {
    const cliqueNodes = [
      'node_hallway_patrol',
      'node_math_olympians',
      'node_school_bullies',
    ];
    let run = createInitialRun();

    for (let i = 0; i < cliqueNodes.length; i++) {
      run = startEncounterByNodeId(run, cliqueNodes[i]);
      const drafted = enterBoosterDraft(run);
      const leoOffer = drafted.pendingBoosterPack!.leo[0];
      const picks: DraftPick[] =
        i === 2
          ? []
          : [
              {
                kidId: 'leo',
                replacedCardId: drafted.squad[0].deck[i],
                newCardId: leoOffer,
              },
            ];

      run = completeDraftAndReturnToOverworld(drafted, picks);
      expect(run.pendingBoosterPack).toBeNull();
      expect(run.activeBattle).toBeNull();
      expect(run.overworld.activeEncounterNodeId).toBeNull();
      expect(run.overworld.defeatedNodeIds).toContain(cliqueNodes[i]);
      if (i < 2) {
        expect(run.squad[0].deck).toContain(leoOffer);
      }
    }

    run = startEncounterByNodeId(run, 'node_administration');
    expect(run.activeBattle!.playerSlots[0].deck).toEqual(run.squad[0].deck);
    expect(run.activeBattle!.enemySlots.map((e) => e.kidId)).toEqual(
      ENCOUNTER_CATALOG[3].enemies.map((e) => e.kidId)
    );

    const finished = enterBoosterDraft(run);
    expect(finished.isRunComplete).toBe(true);
    expect(finished.overworld.defeatedNodeIds).toHaveLength(4);
  });
});

describe('startCurrentEncounter, returnToOverworld & retryCurrentEncounter', () => {
  it('completes run on out-of-bounds encounter index and exits active battle cleanly via returnToOverworld', () => {
    const base = createInitialRun();
    const atLimit = startCurrentEncounter({
      ...base,
      currentEncounterIndex: ENCOUNTER_CATALOG.length,
      pendingBoosterPack: { leo: ['slap_bracelet'] },
    });
    expect(atLimit.isRunComplete).toBe(true);
    expect(atLimit.activeBattle).toBeNull();
    expect(atLimit.pendingBoosterPack).toBeNull();

    const inBattle = startEncounterByNodeId(base, 'node_math_olympians');
    const backOnCampus = returnToOverworld(inBattle);
    expect(backOnCampus.activeBattle).toBeNull();
    expect(backOnCampus.pendingBoosterPack).toBeNull();
    expect(backOnCampus.isRunDefeated).toBe(false);
    expect(backOnCampus.overworld.activeEncounterNodeId).toBeNull();
    expect(backOnCampus.squad).toEqual(inBattle.squad);
  });

  it('retryCurrentEncounter resets HP, round, shields, and defeat flags while preserving drafted decks', () => {
    const draftRun = enterBoosterDraft(
      startEncounterByNodeId(createInitialRun(), 'node_hallway_patrol')
    );
    const leoNewCard = draftRun.pendingBoosterPack!.leo[0];
    const campusRun = completeDraftAndReturnToOverworld(draftRun, [
      { kidId: 'leo', replacedCardId: 'quick_jab', newCardId: leoNewCard },
    ]);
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
      },
    };

    const retried = retryCurrentEncounter(defeatedRun);
    expect(retried.currentEncounterIndex).toBe(1);
    expect(retried.isRunDefeated).toBe(false);
    expect(retried.pendingBoosterPack).toBeNull();
    expect(retried.squad[0].deck).toContain(leoNewCard);

    const battle = retried.activeBattle!;
    expect(battle.round).toBe(1);
    expect(battle.phase).toBe('CARD_PICK');
    expect(battle.winner).toBeNull();
    expect(battle.playerSlots.every((s) => s.currentHp === s.baseDef && !s.isKnockedOut && s.shieldTokens === 0)).toBe(true);
    expect(battle.playerSlots[0].deck).toContain(leoNewCard);
  });
});

describe('serializeRun & deserializeRun', () => {
  it('round-trips overworld, CARD_PICK, mid-PLAYER_TURN, draft, and completed run states', () => {
    const campusRun = createInitialRun();
    expect(deserializeRun(serializeRun(campusRun))).toEqual(campusRun);

    const battleRun = startCurrentEncounter(campusRun);
    expect(deserializeRun(serializeRun(battleRun))).toEqual(battleRun);

    const midTurnRun = buildMidTurnRun();
    const restoredMidTurn = deserializeRun(serializeRun(midTurnRun));
    expect(restoredMidTurn).toEqual(midTurnRun);
    expect(restoredMidTurn.activeBattle!.roundHistory).toHaveLength(2);
    expect(restoredMidTurn.activeBattle!.playerSlots[0].shieldTokens).toBeGreaterThan(0);

    const draftRun = enterBoosterDraft(campusRun);
    expect(deserializeRun(serializeRun(draftRun))).toEqual(draftRun);

    const completeRun = enterBoosterDraft({
      ...campusRun,
      currentEncounterIndex: ENCOUNTER_CATALOG.length - 1,
    });
    expect(deserializeRun(serializeRun(completeRun))).toEqual(completeRun);
  });

  it('throws on invalid JSON, missing runId, or non-array squad', () => {
    expect(() => deserializeRun('{invalid json')).toThrow();
    expect(() => deserializeRun('')).toThrow();
    expect(() => deserializeRun('null')).toThrow();
    expect(() => deserializeRun(JSON.stringify({ squad: [] }))).toThrow(
      'Invalid RunStateJSON format.'
    );
    expect(() => deserializeRun(JSON.stringify({ runId: '', squad: [] }))).toThrow(
      'Invalid RunStateJSON format.'
    );
    expect(() => deserializeRun(JSON.stringify({ runId: 'run_1', squad: {} }))).toThrow(
      'Invalid RunStateJSON format.'
    );
  });
});
