import { describe, it, expect } from 'vitest';
import {
  initBattle,
  startRound,
  selectRoundCard,
  undoRoundCardSelection,
  confirmRoundCardSelections,
  executePlayerAction,
  undoLastPlayerAction,
  beginEnemyTurn,
  executeSingleEnemyAction,
  finishEnemyTurn,
  executeEnemyTurn,
  getEnemyIntentInfo,
  applyImmediateKnockouts,
  evaluateBattleWinner,
} from '../src/engine/battleEngine';
import type { BattleState } from '../src/models/types';
import {
  createInitialRun,
  generateBoosterPack,
  applyDraft,
  enterBoosterDraft,
  completeDraftAndAdvance,
  retryCurrentEncounter,
  advanceToNextEncounter,
  serializeRun,
  deserializeRun,
  setSquadActiveCards,
} from '../src/engine/runManager';
import { ENCOUNTER_CATALOG, CARD_CATALOG } from '../src/data/catalogs';

function enterPlayerTurnWithDefaults(
  state: BattleState,
  overrides: Record<string, string> = {}
): BattleState {
  let working: BattleState = {
    ...state,
    playerSlots: state.playerSlots.map((slot) => {
      const overrideId = overrides[slot.kidId];
      if (!overrideId || slot.drawnCardIds.includes(overrideId)) {
        return slot;
      }
      return {
        ...slot,
        drawnCardIds: [overrideId, slot.drawnCardIds[1] ?? slot.deck[1]],
      };
    }),
  };

  for (const slot of working.playerSlots) {
    if (!slot.isKnockedOut) {
      const pick = overrides[slot.kidId] ?? slot.drawnCardIds[0];
      working = selectRoundCard(working, slot.kidId, pick);
    }
  }

  return confirmRoundCardSelections(working);
}

describe('Homeroom Heroes — Core Battle Engine', () => {
  it('initializes a 3v3 battle in CARD_PICK drawing 2 cards per kid, supports undo, and commits enemy intents on start', () => {
    const run = createInitialRun();
    expect(run.activeBattle).not.toBeNull();
    let battle = run.activeBattle!;

    expect(battle.playerSlots).toHaveLength(3);
    expect(battle.enemySlots).toHaveLength(3);
    expect(battle.round).toBe(1);
    expect(battle.phase).toBe('CARD_PICK');
    expect(battle.winner).toBeNull();

    for (const slot of battle.playerSlots) {
      expect(slot.drawnCardIds).toHaveLength(2);
      expect(slot.drawnCardIds[0]).not.toBe(slot.drawnCardIds[1]);
      expect(slot.pickedCardId).toBeNull();
      expect(slot.damageTokens).toBe(0);
      expect(slot.isKnockedOut).toBe(false);
    }

    // Select cards for all 3 kids, then undo Leo
    battle = selectRoundCard(battle, 'leo', battle.playerSlots[0].drawnCardIds[0]);
    battle = selectRoundCard(battle, 'maya', battle.playerSlots[1].drawnCardIds[1]);
    battle = selectRoundCard(battle, 'sam', battle.playerSlots[2].drawnCardIds[0]);
    expect(battle.playerSlots.every((s) => s.pickedCardId !== null)).toBe(true);

    battle = undoRoundCardSelection(battle, 'leo');
    expect(battle.playerSlots[0].pickedCardId).toBeNull();
    expect(() => confirmRoundCardSelections(battle)).toThrow();

    // Re-pick Leo, swap directly to first choice, toggle off, then re-pick and confirm
    const leoFirstChoice = battle.playerSlots[0].drawnCardIds[0];
    const leoSecondChoice = battle.playerSlots[0].drawnCardIds[1];
    battle = selectRoundCard(battle, 'leo', leoSecondChoice);
    expect(battle.playerSlots[0].pickedCardId).toBe(leoSecondChoice);
    battle = selectRoundCard(battle, 'leo', leoFirstChoice);
    expect(battle.playerSlots[0].pickedCardId).toBe(leoFirstChoice);
    battle = selectRoundCard(battle, 'leo', leoFirstChoice);
    expect(battle.playerSlots[0].pickedCardId).toBeNull();
    battle = selectRoundCard(battle, 'leo', leoSecondChoice);
    battle = confirmRoundCardSelections(battle);

    expect(battle.phase).toBe('PLAYER_TURN');
    expect(battle.playerSlots[0].cardId).toBeDefined();
    expect(battle.enemySlots[0].order).toBe(1);
    expect(battle.enemySlots[1].order).toBe(2);
    expect(battle.enemySlots[2].order).toBe(3);
    for (const enemy of battle.enemySlots) {
      expect(enemy.targetIndex).toBeGreaterThanOrEqual(0);
      expect(enemy.targetIndex).toBeLessThanOrEqual(2);
    }
  });

  it('discards used cards each round and shuffles discardPile when drawPile lacks enough choices', () => {
    const run = createInitialRun();
    let battle = run.activeBattle!;
    const deckSize = battle.playerSlots[0].deck.length;
    expect(deckSize).toBe(6);
    const usedByLeo: string[] = [];

    // Rounds 1-(deckSize-1): 6 -> 5 -> 4 -> 3 -> 2 -> 1 remaining in drawPile
    for (let round = 1; round <= deckSize - 1; round++) {
      const leoSlot = battle.playerSlots[0];
      expect(leoSlot.drawnCardIds).toHaveLength(2);
      // Previously discarded cards must not be drawn while drawPile has >= 2 cards
      for (const prevUsed of usedByLeo) {
        expect(leoSlot.drawnCardIds).not.toContain(prevUsed);
      }

      const pickLeo = leoSlot.drawnCardIds[0];
      usedByLeo.push(pickLeo);
      battle = selectRoundCard(battle, 'leo', pickLeo);
      battle = selectRoundCard(battle, 'maya', battle.playerSlots[1].drawnCardIds[0]);
      battle = selectRoundCard(battle, 'sam', battle.playerSlots[2].drawnCardIds[0]);
      battle = confirmRoundCardSelections(battle);

      expect(battle.playerSlots[0].discardPile).toEqual(usedByLeo);
      expect(battle.playerSlots[0].drawPile).toHaveLength(deckSize - round);

      battle = startRound(battle, round + 1);
    }

    // Next round: only 1 card left in drawPile (< 2 choices needed) -> reshuffles discardPile
    const reshuffledLeo = battle.playerSlots[0];
    expect(reshuffledLeo.drawnCardIds).toHaveLength(2);
    expect(reshuffledLeo.drawnCardIds[0]).not.toBe(reshuffledLeo.drawnCardIds[1]);
    expect(reshuffledLeo.drawPile).toHaveLength(deckSize);
    expect(reshuffledLeo.discardPile).toHaveLength(0);

    // Supports alternative choice counts (e.g. 3 choices when only 2 left in drawPile)
    const customRound = startRound(
      {
        ...battle,
        playerSlots: battle.playerSlots.map((s, idx) =>
          idx === 0
            ? {
                ...s,
                drawPile: s.deck.slice(0, 2),
                discardPile: s.deck.slice(2),
              }
            : s
        ),
      },
      7,
      3
    );
    expect(customRound.playerSlots[0].drawnCardIds).toHaveLength(3);
    expect(new Set(customRound.playerSlots[0].drawnCardIds).size).toBe(3);
    expect(customRound.playerSlots[0].drawPile).toHaveLength(deckSize);
    expect(customRound.playerSlots[0].discardPile).toHaveLength(0);
  });

  it('executes a player action immediately without waiting for other kids', () => {
    const run = createInitialRun();
    const battle = enterPlayerTurnWithDefaults(run.activeBattle!, {
      leo: 'strike_vanguard',
      maya: 'shield_wall',
      sam: 'distraction_glare',
    });
    const targetOriginalDef = battle.enemySlots[0].baseDef;

    const afterAction = executePlayerAction(battle, 'leo', 0);

    // Leo acted 1st with Strike Vanguard (+2 ATK if 1st -> 5 total)
    const leoSlot = afterAction.playerSlots.find((s) => s.kidId === 'leo')!;
    expect(leoSlot.hasActed).toBe(true);
    expect(leoSlot.order).toBe(1);
    expect(leoSlot.currentAtk).toBe(5);

    // Enemy 0 took immediate damage without reducing baseDef
    expect(afterAction.enemySlots[0].damageTokens).toBe(5);
    expect(afterAction.enemySlots[0].baseDef).toBe(targetOriginalDef);
    expect(afterAction.enemySlots[0].isKnockedOut).toBe(true); // Tim has 5 DEF
    expect(afterAction.phase).toBe('PLAYER_TURN');
    expect(afterAction.playerActionsTaken).toBe(1);
  });

  it('triggers ORDER_BONUS (+2 ATK) for Sam when acting 2nd', () => {
    const run = createInitialRun();
    let battle = enterPlayerTurnWithDefaults(run.activeBattle!, {
      leo: 'strike_vanguard',
      maya: 'shield_wall',
      sam: 'distraction_glare',
    });

    // Act 1st with Maya (who does not get ORDER_BONUS)
    battle = executePlayerAction(battle, 'maya', 1);
    // Act 2nd with Sam (Distraction Glare: +2 ATK if acting 2nd -> 2 + 2 = 4)
    battle = executePlayerAction(battle, 'sam', 1);

    const samSlot = battle.playerSlots.find((s) => s.kidId === 'sam')!;
    expect(samSlot.order).toBe(2);
    expect(samSlot.currentAtk).toBe(4);
    expect(battle.enemySlots[1].damageTokens).toBe(5); // Maya (1) + Sam (4)
  });

  it('transfers Rally Shout BUFF_NEXT_ALLY to whichever ally acts next', () => {
    const runWithRally = setSquadActiveCards(createInitialRun(), {
      leo: 'rally_shout',
    });
    let battle = enterPlayerTurnWithDefaults(
      initBattle(runWithRally.squad, ENCOUNTER_CATALOG[0]),
      { leo: 'rally_shout', maya: 'shield_wall', sam: 'distraction_glare' }
    );

    battle = executePlayerAction(battle, 'leo', 0);
    expect(battle.pendingPlayerAtkBuff).toBe(2);

    // Sam acts next and consumes the +2 ATK buff (base 2 + ORDER_BONUS 2 + Rally 2 = 6)
    battle = executePlayerAction(battle, 'sam', 1);
    const samSlot = battle.playerSlots.find((s) => s.kidId === 'sam')!;
    expect(samSlot.currentAtk).toBe(6);
    expect(battle.pendingPlayerAtkBuff).toBe(0);
  });

  it('supports deterministic undo of player actions within the round', () => {
    const run = createInitialRun();
    const initial = enterPlayerTurnWithDefaults(run.activeBattle!, {
      leo: 'strike_vanguard',
      maya: 'shield_wall',
      sam: 'distraction_glare',
    });

    const afterOne = executePlayerAction(initial, 'leo', 0);
    expect(afterOne.roundHistory).toHaveLength(1);
    expect(afterOne.enemySlots[0].isKnockedOut).toBe(true);

    const afterTwo = executePlayerAction(afterOne, 'maya', 1);
    expect(afterTwo.roundHistory).toHaveLength(2);
    expect(afterTwo.playerActionsTaken).toBe(2);

    const undoneOnce = undoLastPlayerAction(afterTwo);
    expect(undoneOnce.roundHistory).toHaveLength(1);
    expect(undoneOnce.playerActionsTaken).toBe(1);
    expect(undoneOnce.enemySlots[1].damageTokens).toBe(0);
    expect(undoneOnce.playerSlots.find((s) => s.kidId === 'maya')!.hasActed).toBe(false);

    const undoneTwice = undoLastPlayerAction(undoneOnce);
    expect(undoneTwice.roundHistory).toHaveLength(0);
    expect(undoneTwice.playerActionsTaken).toBe(0);
    expect(undoneTwice.enemySlots[0].damageTokens).toBe(0);
    expect(undoneTwice.enemySlots[0].isKnockedOut).toBe(false);
    expect(undoneTwice.enemySlots[0].order).toBe(1);
  });

  it('redirects enemy attacks to Taunt cards during executeEnemyTurn and exposes intent', () => {
    const run = createInitialRun();
    let battle = enterPlayerTurnWithDefaults(run.activeBattle!, {
      leo: 'strike_vanguard',
      maya: 'shield_wall',
      sam: 'distraction_glare',
    });

    // Maya has Heavy Backpack (TAUNT). Force enemies to raw-target Leo (index 0)
    battle = {
      ...battle,
      enemySlots: battle.enemySlots.map((e) => ({ ...e, targetIndex: 0 })),
    };

    const intent0 = getEnemyIntentInfo(battle, 0)!;
    expect(intent0.effectiveTargetIndex).toBe(1); // Redirected to Maya (index 1)
    expect(intent0.isRedirectedByTaunt).toBe(true);

    const nextRound = executeEnemyTurn(battle);
    const mayaAfter = nextRound.playerSlots.find((s) => s.kidId === 'maya')!;
    const leoAfter = nextRound.playerSlots.find((s) => s.kidId === 'leo')!;
    expect(mayaAfter.damageTokens).toBeGreaterThan(0);
    expect(leoAfter.damageTokens).toBe(0);
  });

  it('executes enemy turn top-down, cancels KO enemies, and starts Round 2 in CARD_PICK retaining damage', () => {
    const run = createInitialRun();
    let battle = enterPlayerTurnWithDefaults(run.activeBattle!, {
      leo: 'strike_vanguard',
      maya: 'shield_wall',
      sam: 'distraction_glare',
    });

    // Leo knocks out Enemy 0 (Tim, 5 DEF) before Enemy Turn
    battle = executePlayerAction(battle, 'leo', 0);
    expect(battle.enemySlots[0].isKnockedOut).toBe(true);

    // End Turn manually -> surviving enemies (1 & 2) act top-down, then Round 2 starts in CARD_PICK
    const nextRound = executeEnemyTurn(battle);
    expect(nextRound.round).toBe(2);
    expect(nextRound.phase).toBe('CARD_PICK');
    expect(nextRound.roundHistory).toHaveLength(0);
    expect(nextRound.playerActionsTaken).toBe(0);
    expect(nextRound.enemySlots[0].isKnockedOut).toBe(true);
    expect(nextRound.playerSlots.every((p) => !p.hasActed)).toBe(true);
    expect(nextRound.playerSlots.every((p) => p.drawnCardIds.length === 2)).toBe(true);
    // Maya (Taunt) absorbed hits from the surviving enemies and retains tokens in Round 2
    expect(nextRound.playerSlots[1].damageTokens).toBeGreaterThan(0);
  });

  it('evaluates VICTORY immediately when all enemies are knocked out', () => {
    const run = createInitialRun();
    const battle = enterPlayerTurnWithDefaults(run.activeBattle!);

    for (const enemy of battle.enemySlots) {
      enemy.damageTokens = enemy.baseDef;
    }

    const koChecked = applyImmediateKnockouts(battle);
    const resolved = evaluateBattleWinner(koChecked);
    expect(resolved.winner).toBe('PLAYER');
    expect(resolved.phase).toBe('RESOLUTION');
  });

  it('evaluates DEFEAT when all player kids are knocked out', () => {
    const run = createInitialRun();
    const battle = enterPlayerTurnWithDefaults(run.activeBattle!);

    for (const player of battle.playerSlots) {
      player.damageTokens = player.baseDef;
    }

    const koChecked = applyImmediateKnockouts(battle);
    const resolved = evaluateBattleWinner(koChecked);
    expect(resolved.winner).toBe('ENEMY');
    expect(resolved.phase).toBe('RESOLUTION');
  });

  it('supports sequential step-by-step enemy turn resolution for choreographed playback', () => {
    const run = createInitialRun();
    let battle = beginEnemyTurn(enterPlayerTurnWithDefaults(run.activeBattle!));
    expect(battle.phase).toBe('ENEMY_TURN');

    battle = executeSingleEnemyAction(battle, 0);
    expect(battle.enemySlots[0].hasActed).toBe(true);
    expect(battle.enemySlots[1].hasActed).toBe(false);

    battle = executeSingleEnemyAction(battle, 1);
    battle = executeSingleEnemyAction(battle, 2);
    expect(battle.enemySlots.every((e) => e.hasActed)).toBe(true);

    const round2 = finishEnemyTurn(battle);
    expect(round2.round).toBe(2);
    expect(round2.phase).toBe('CARD_PICK');
    expect(round2.enemySlots.every((e) => !e.hasActed)).toBe(true);
  });

  it('keeps DEF intrinsic to kids/enemies and absorbs damage with round-long shieldTokens', () => {
    const run = createInitialRun();
    let battle = enterPlayerTurnWithDefaults(run.activeBattle!, {
      leo: 'strike_vanguard',
      maya: 'shield_wall',
      sam: 'distraction_glare',
    });

    const maya = battle.playerSlots.find((s) => s.kidId === 'maya')!;
    expect(maya.baseDef).toBe(9);
    expect(maya.shieldTokens).toBe(0);

    // Grant 3 round shield tokens to Maya and verify damage absorption + end-of-round reset
    battle = {
      ...battle,
      playerSlots: battle.playerSlots.map((s) =>
        s.kidId === 'maya' ? { ...s, shieldTokens: 3 } : s
      ),
    };

    // Enemy 0 hits Maya for 2 damage -> completely absorbed by 3 shield (1 shield left, 0 damage tokens)
    battle = beginEnemyTurn(battle);
    battle = executeSingleEnemyAction(battle, 0);
    const mayaMidTurn = battle.playerSlots.find((s) => s.kidId === 'maya')!;
    expect(mayaMidTurn.shieldTokens).toBe(1);
    expect(mayaMidTurn.damageTokens).toBe(0);

    // Remaining shield resets at the end of the round
    const round2 = finishEnemyTurn(battle);
    const mayaRound2 = round2.playerSlots.find((s) => s.kidId === 'maya')!;
    expect(mayaRound2.shieldTokens).toBe(0);
    expect(mayaRound2.baseDef).toBe(9);
  });

  it('keeps cards strictly attack-only or shield-only and grants shields to targeted teammates', () => {
    for (const card of CARD_CATALOG) {
      if ((card.shield ?? 0) > 0) {
        expect(card.baseAtk).toBe(0);
      } else {
        expect(card.baseAtk).toBeGreaterThan(0);
      }
    }

    const run = createInitialRun();
    let battle = enterPlayerTurnWithDefaults(run.activeBattle!, {
      leo: 'rally_shout',
      maya: 'lunch_tray_guard',
      sam: 'distraction_glare',
    });

    // Maya holding shield card has 0 ATK
    expect(battle.playerSlots[1].currentAtk).toBe(0);

    // Leo uses Rally Shout (+2 ATK for next attacking ally)
    battle = executePlayerAction(battle, 'leo', 0);
    expect(battle.pendingPlayerAtkBuff).toBe(2);

    // Maya shields teammate Leo (index 0) for +3 -> Leo gets shield, Rally buff stays intact
    battle = executePlayerAction(battle, 'maya', 0);
    expect(battle.playerSlots[0].shieldTokens).toBe(3);
    expect(battle.playerSlots[1].shieldTokens).toBe(0);
    expect(battle.playerSlots[1].hasActed).toBe(true);
    expect(battle.pendingPlayerAtkBuff).toBe(2);

    // Undo reverts Leo's shield and restores Maya's ready state
    const undone = undoLastPlayerAction(battle);
    expect(undone.playerSlots[0].shieldTokens).toBe(0);
    expect(undone.playerSlots[1].hasActed).toBe(false);

    // Re-apply shield to Leo and ensure Sam consumes the Rally buff when attacking
    battle = executePlayerAction(undone, 'maya', 0);
    battle = executePlayerAction(battle, 'sam', 1);
    expect(battle.pendingPlayerAtkBuff).toBe(0);
    expect(battle.playerSlots[0].shieldTokens).toBe(3);

    // Enemy 1 (Becky) hits Leo (who has 3 shield) -> shield absorbs damage before damageTokens
    battle = beginEnemyTurn(battle);
    battle = executeSingleEnemyAction(battle, 1);
    expect(battle.playerSlots[0].damageTokens).toBe(0);
    expect(battle.playerSlots[0].shieldTokens).toBeLessThan(3);

    // Next round clears player shields
    const round2 = finishEnemyTurn(battle);
    expect(round2.playerSlots[0].shieldTokens).toBe(0);
  });

  it('allows enemies to shield only enemy teammates and absorbs player attacks next turn', () => {
    const run = createInitialRun();
    const mathBattle = initBattle(run.squad, ENCOUNTER_CATALOG[1]);
    let battle = enterPlayerTurnWithDefaults(mathBattle, {
      leo: 'strike_vanguard',
      maya: 'binder_bash',
      sam: 'distraction_glare',
    });

    // Stage 2 Enemy 2 (Chester) has Geometry Barrier (shield: 3)
    const chesterIntent = getEnemyIntentInfo(battle, 2)!;
    expect(chesterIntent.intentKind).toBe('SHIELD');
    expect(chesterIntent.projectedShield).toBe(3);
    expect(chesterIntent.effectiveTargetIndex).not.toBeNull();
    const shieldedEnemyIdx = chesterIntent.effectiveTargetIndex!;

    // Run Enemy Turn -> Chester shields targeted enemy teammate
    battle = executeEnemyTurn(battle);
    expect(battle.round).toBe(2);
    expect(battle.enemySlots[shieldedEnemyIdx].shieldTokens).toBe(3);

    // Round 2 PLAYER_TURN: attacking the shielded enemy hits their shield first
    battle = enterPlayerTurnWithDefaults(battle, {
      leo: 'strike_vanguard',
      maya: 'binder_bash',
      sam: 'distraction_glare',
    });
    battle = executePlayerAction(battle, 'leo', shieldedEnemyIdx);
    // Leo deals 5 ATK (3 base + 2 first-in-line) against 3 shield -> 2 unblocked damage
    expect(battle.enemySlots[shieldedEnemyIdx].shieldTokens).toBe(0);
    expect(battle.enemySlots[shieldedEnemyIdx].damageTokens).toBe(2);

    // Unused shields on enemies expire when the next ENEMY_TURN begins
    battle = {
      ...battle,
      enemySlots: battle.enemySlots.map((e, idx) =>
        idx === 0 ? { ...e, shieldTokens: 4 } : e
      ),
    };
    const nextEnemyTurn = beginEnemyTurn(battle);
    expect(nextEnemyTurn.enemySlots[0].shieldTokens).toBe(0);
  });
});

describe('Homeroom Heroes — Portable Run State & Gauntlet Manager', () => {
  it('serializes and deserializes the entire run state with 100% integrity', () => {
    const initialRun = createInitialRun();
    const jsonStr = serializeRun(initialRun);

    const restoredRun = deserializeRun(jsonStr);
    expect(restoredRun.runId).toBe(initialRun.runId);
    expect(restoredRun.currentEncounterIndex).toBe(0);
    expect(restoredRun.squad).toHaveLength(3);
    expect(restoredRun.activeBattle?.round).toBe(1);
    expect(restoredRun.activeBattle?.playerSlots).toHaveLength(3);
  });

  it('generates booster packs and applies draft picks to upgrade decks', () => {
    const run = createInitialRun();
    const booster = generateBoosterPack(run.squad);

    expect(booster['leo']).toBeDefined();
    expect(booster['maya']).toBeDefined();
    expect(booster['sam']).toBeDefined();
    expect(booster['leo'].length).toBeGreaterThanOrEqual(1);

    const leoNewCard = booster['leo'][0].id;
    const leoOldCard = run.squad[0].deck[0];

    const upgradedRun = applyDraft(run, [
      { kidId: 'leo', newCardId: leoNewCard, replacedCardId: leoOldCard },
    ]);

    const leoMember = upgradedRun.squad.find((s) => s.kidId === 'leo')!;
    expect(leoMember.deck).toContain(leoNewCard);
    expect(leoMember.deck).not.toContain(leoOldCard);
  });

  it('advances through the 4-stage gauntlet up to The Administration', () => {
    let run = createInitialRun();
    expect(run.currentEncounterIndex).toBe(0);
    expect(ENCOUNTER_CATALOG[0].name).toBe('Hallway Patrol');

    // Advance Stage 1 -> Stage 2
    run = advanceToNextEncounter(run);
    expect(run.currentEncounterIndex).toBe(1);
    expect(ENCOUNTER_CATALOG[1].name).toBe('Math Olympians');

    // Advance Stage 2 -> Stage 3
    run = advanceToNextEncounter(run);
    expect(run.currentEncounterIndex).toBe(2);
    expect(ENCOUNTER_CATALOG[2].name).toBe('The School Bullies');

    // Advance Stage 3 -> Stage 4 (Boss)
    run = advanceToNextEncounter(run);
    expect(run.currentEncounterIndex).toBe(3);
    expect(ENCOUNTER_CATALOG[3].name).toBe('The Administration');
    expect(run.isRunComplete).toBe(false);

    // Defeating final boss completes the run
    run = advanceToNextEncounter(run);
    expect(run.isRunComplete).toBe(true);
  });

  it('persists booster pack draft choices, updates active cards, and retries current stage cleanly', () => {
    const run = createInitialRun();
    const draftRun = enterBoosterDraft(run);
    expect(draftRun.activeBattle).toBeNull();
    expect(draftRun.pendingBoosterPack).not.toBeNull();
    expect(draftRun.pendingBoosterPack!['leo']).toHaveLength(3);
    expect(draftRun.pendingBoosterPack!['leo']).not.toContain('principal_expulsion');

    const pickedId = draftRun.pendingBoosterPack!['leo'][0];
    const replacedId = draftRun.squad[0].deck[0];
    const nextRun = completeDraftAndAdvance(
      draftRun,
      [{ kidId: 'leo', newCardId: pickedId, replacedCardId: replacedId }],
      { leo: pickedId, maya: draftRun.squad[1].deck[1], sam: draftRun.squad[2].deck[0] }
    );

    expect(nextRun.currentEncounterIndex).toBe(1);
    expect(nextRun.pendingBoosterPack).toBeNull();
    expect(nextRun.activeBattle).not.toBeNull();
    expect(nextRun.squad[0].activeCardId).toBe(pickedId);
    expect(nextRun.activeBattle!.playerSlots[0].cardId).toBe(pickedId);

    // Simulate damage then retry current stage without resetting stage index or drafted decks
    nextRun.activeBattle!.playerSlots[0].damageTokens = 4;
    const retried = retryCurrentEncounter(nextRun);
    expect(retried.currentEncounterIndex).toBe(1);
    expect(retried.activeBattle!.round).toBe(1);
    expect(retried.activeBattle!.playerSlots[0].damageTokens).toBe(0);
    expect(retried.squad[0].activeCardId).toBe(pickedId);
  });
});
