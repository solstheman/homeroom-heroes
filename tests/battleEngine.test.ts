import { describe, it, expect } from 'vitest';
import {
  initBattle,
  startRound,
  selectRoundCard,
  undoRoundCardSelection,
  confirmRoundCardSelections,
  executePlayerAction,
  canUndoPlayerAction,
  undoLastPlayerAction,
  shouldAutoEndPlayerTurn,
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
  createInitialRun as createOverworldRun,
  generateBoosterPack,
  applyDraft,
  enterBoosterDraft,
  completeDraftAndReturnToOverworld,
  retryCurrentEncounter,
  startCurrentEncounter,
  startEncounterByNodeId,
  serializeRun,
  deserializeRun,
  setSquadActiveCards,
} from '../src/engine/runManager';
import { ENCOUNTER_CATALOG, CARD_CATALOG } from '../src/data/catalogs';

function createInitialRun() {
  return startCurrentEncounter(createOverworldRun());
}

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
      expect(slot.currentHp).toBe(slot.baseDef);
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

    // Enemy 0 took immediate damage reducing currentHp to 0 without changing baseDef
    expect(afterAction.enemySlots[0].currentHp).toBe(0);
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
    expect(battle.enemySlots[1].currentHp).toBe(1); // Becky (6 HP) - Maya (1) - Sam (4) = 1 HP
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
    expect(undoneOnce.enemySlots[1].currentHp).toBe(undoneOnce.enemySlots[1].baseDef);
    expect(undoneOnce.playerSlots.find((s) => s.kidId === 'maya')!.hasActed).toBe(false);

    const undoneTwice = undoLastPlayerAction(undoneOnce);
    expect(undoneTwice.roundHistory).toHaveLength(0);
    expect(undoneTwice.playerActionsTaken).toBe(0);
    expect(undoneTwice.enemySlots[0].currentHp).toBe(undoneTwice.enemySlots[0].baseDef);
    expect(undoneTwice.enemySlots[0].isKnockedOut).toBe(false);
    expect(undoneTwice.enemySlots[0].order).toBe(1);
  });

  it('guards canUndoPlayerAction across phases and restores buffs, debuffs, logs, and action order on undo', () => {
    const run = createInitialRun();
    const cardPickBattle = run.activeBattle!;
    expect(canUndoPlayerAction(cardPickBattle)).toBe(false);

    const initial = enterPlayerTurnWithDefaults(cardPickBattle, {
      leo: 'rally_shout',
      maya: 'pocket_sand',
      sam: 'distraction_glare',
    });
    expect(canUndoPlayerAction(initial)).toBe(false);
    const initialLogLength = initial.combatLog.length;
    const enemy1OriginalAtk = initial.enemySlots[1].currentAtk;

    // 1. Leo uses Rally Shout (+2 ATK for next ally) on Enemy 0
    const afterLeo = executePlayerAction(initial, 'leo', 0);
    expect(canUndoPlayerAction(afterLeo)).toBe(true);
    expect(afterLeo.pendingPlayerAtkBuff).toBe(2);

    // 2. Maya uses Pocket Sand on Enemy 1 (6 DEF, survives 4 DMG) -> consumes Rally +2 ATK and debuffs Enemy 1 ATK by 2
    const afterMaya = executePlayerAction(afterLeo, 'maya', 1);
    expect(afterMaya.roundHistory).toHaveLength(2);
    expect(afterMaya.pendingPlayerAtkBuff).toBe(0);
    expect(afterMaya.enemySlots[1].isKnockedOut).toBe(false);
    expect(afterMaya.enemySlots[1].roundAtkModifier).toBe(-2);
    expect(afterMaya.enemySlots[1].currentAtk).toBeLessThan(enemy1OriginalAtk);

    // Undo Maya -> Rally buff, Enemy 1 ATK, Maya's acted flag, and combat log are restored
    const undoneMaya = undoLastPlayerAction(afterMaya);
    expect(canUndoPlayerAction(undoneMaya)).toBe(true);
    expect(undoneMaya.roundHistory).toHaveLength(1);
    expect(undoneMaya.pendingPlayerAtkBuff).toBe(2);
    expect(undoneMaya.enemySlots[1].roundAtkModifier).toBe(0);
    expect(undoneMaya.enemySlots[1].currentAtk).toBe(enemy1OriginalAtk);
    expect(undoneMaya.playerSlots[1].hasActed).toBe(false);
    expect(undoneMaya.combatLog).toHaveLength(afterLeo.combatLog.length);

    // Re-act with Sam 2nd instead of Maya -> Sam gets ORDER_BONUS (+2) + Rally (+2) = 6 ATK
    const afterSamSecond = executePlayerAction(undoneMaya, 'sam', 1);
    expect(afterSamSecond.playerSlots[2].order).toBe(2);
    expect(afterSamSecond.playerSlots[2].currentAtk).toBe(6);
    expect(afterSamSecond.pendingPlayerAtkBuff).toBe(0);

    // Undo twice back to start of PLAYER_TURN -> log matches initial, drawPile/discardPile cloned cleanly
    const backToStart = undoLastPlayerAction(undoLastPlayerAction(afterSamSecond));
    expect(canUndoPlayerAction(backToStart)).toBe(false);
    expect(backToStart.combatLog).toHaveLength(initialLogLength);
    expect(backToStart.playerSlots[0].drawPile).not.toBe(
      afterLeo.roundHistory[0].playerSlots[0].drawPile
    );

    // Once ENEMY_TURN begins, roundHistory is cleared and undo is disabled
    const inEnemyTurn = beginEnemyTurn(afterLeo);
    expect(canUndoPlayerAction(inEnemyTurn)).toBe(false);
    expect(undoLastPlayerAction(inEnemyTurn)).toBe(inEnemyTurn);

    // Once battle reaches RESOLUTION with a winner, undo is disabled
    const wonBattle: BattleState = {
      ...afterLeo,
      phase: 'RESOLUTION',
      winner: 'PLAYER',
    };
    expect(canUndoPlayerAction(wonBattle)).toBe(false);
    expect(undoLastPlayerAction(wonBattle)).toBe(wonBattle);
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
    expect(mayaAfter.currentHp).toBeLessThan(mayaAfter.baseDef);
    expect(leoAfter.currentHp).toBe(leoAfter.baseDef);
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
    // Maya (Taunt) absorbed hits from the surviving enemies and retains missing HP in Round 2
    expect(nextRound.playerSlots[1].currentHp).toBeLessThan(
      nextRound.playerSlots[1].baseDef
    );
  });

  it('evaluates VICTORY immediately when all enemies are knocked out', () => {
    const run = createInitialRun();
    const battle = enterPlayerTurnWithDefaults(run.activeBattle!);

    for (const enemy of battle.enemySlots) {
      enemy.currentHp = 0;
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
      player.currentHp = 0;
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

  it('keeps DEF intrinsic to kids/enemies and absorbs damage with persistent shieldTokens across rounds', () => {
    const run = createInitialRun();
    let battle = enterPlayerTurnWithDefaults(run.activeBattle!, {
      leo: 'strike_vanguard',
      maya: 'shield_wall',
      sam: 'distraction_glare',
    });

    const maya = battle.playerSlots.find((s) => s.kidId === 'maya')!;
    expect(maya.baseDef).toBe(9);
    expect(maya.shieldTokens).toBe(0);

    battle = {
      ...battle,
      playerSlots: battle.playerSlots.map((s) =>
        s.kidId === 'maya' ? { ...s, shieldTokens: 3 } : s
      ),
    };

    battle = beginEnemyTurn(battle);
    battle = executeSingleEnemyAction(battle, 0);
    const mayaMidTurn = battle.playerSlots.find((s) => s.kidId === 'maya')!;
    expect(mayaMidTurn.shieldTokens).toBe(1);
    expect(mayaMidTurn.currentHp).toBe(mayaMidTurn.baseDef);

    const round2 = finishEnemyTurn(battle);
    const mayaRound2 = round2.playerSlots.find((s) => s.kidId === 'maya')!;
    expect(mayaRound2.shieldTokens).toBe(1);
    expect(mayaRound2.baseDef).toBe(9);

    const round2PlayerTurn = enterPlayerTurnWithDefaults(round2, {
      leo: 'strike_vanguard',
      maya: 'shield_wall',
      sam: 'distraction_glare',
    });
    const mayaRound2Active = round2PlayerTurn.playerSlots.find(
      (s) => s.kidId === 'maya'
    )!;
    expect(mayaRound2Active.shieldTokens).toBe(1);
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

    battle = beginEnemyTurn(battle);
    battle = executeSingleEnemyAction(battle, 1);
    const remainingShield = battle.playerSlots[0].shieldTokens;
    expect(battle.playerSlots[0].currentHp).toBe(battle.playerSlots[0].baseDef);
    expect(remainingShield).toBeLessThan(3);

    const round2 = finishEnemyTurn(battle);
    expect(round2.playerSlots[0].shieldTokens).toBe(remainingShield);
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
    expect(battle.enemySlots[shieldedEnemyIdx].currentHp).toBe(
      battle.enemySlots[shieldedEnemyIdx].baseDef - 2
    );

    battle = {
      ...battle,
      enemySlots: battle.enemySlots.map((e, idx) =>
        idx === 0 ? { ...e, shieldTokens: 4 } : e
      ),
    };
    const nextEnemyTurn = beginEnemyTurn(battle);
    expect(nextEnemyTurn.enemySlots[0].shieldTokens).toBe(4);
  });

  it('clamps overkill damage at 0 HP and evaluates PRISTINE_BONUS / EXECUTE_BONUS against currentHp', () => {
    const run = createInitialRun();
    let battle = enterPlayerTurnWithDefaults(run.activeBattle!, {
      leo: 'hallway_tackle', // 4 ATK, EXECUTE_BONUS (+2 if target below full HP)
      maya: 'binder_bash', // 3 ATK, PRISTINE_BONUS (+2 while at full HP)
      sam: 'distraction_glare',
    });

    // Enemy 1 (Becky, 6/6 HP) at full health -> Maya's Binder Bash triggers PRISTINE_BONUS (3 + 2 = 5 -> 1/6 HP)
    battle = executePlayerAction(battle, 'maya', 1);
    expect(battle.enemySlots[1].currentHp).toBe(1);
    expect(battle.enemySlots[1].isKnockedOut).toBe(false);

    // Enemy 1 is now damaged (1/6 HP) -> Leo's Hallway Tackle triggers EXECUTE_BONUS (4 + 2 = 6 overkill -> clamps at 0/6 HP & KO)
    battle = executePlayerAction(battle, 'leo', 1);
    expect(battle.enemySlots[1].currentHp).toBe(0);
    expect(battle.enemySlots[1].isKnockedOut).toBe(true);

    // Undoing Leo and damaging Maya first stops PRISTINE_BONUS on a fresh target
    const fresh = enterPlayerTurnWithDefaults(createInitialRun().activeBattle!, {
      leo: 'hallway_tackle',
      maya: 'binder_bash',
      sam: 'distraction_glare',
    });
    // Leo attacks full-health Becky (6/6) -> no EXECUTE_BONUS -> deals 4 (2/6 HP)
    const afterFullTargetHit = executePlayerAction(fresh, 'leo', 1);
    expect(afterFullTargetHit.enemySlots[1].currentHp).toBe(2);

    // Maya below full health (8/9) attacking full-health Becky (6/6) -> no PRISTINE_BONUS -> deals 3 (3/6 HP)
    const damagedMayaBattle: BattleState = {
      ...fresh,
      playerSlots: fresh.playerSlots.map((s) =>
        s.kidId === 'maya' ? { ...s, currentHp: s.baseDef - 1 } : s
      ),
    };
    const afterDamagedMayaHit = executePlayerAction(damagedMayaBattle, 'maya', 1);
    expect(afterDamagedMayaHit.enemySlots[1].currentHp).toBe(3);
  });

  it('does not auto-end turn when autoEndEnabled is false even after all living kids act', () => {
    const run = createInitialRun();
    let battle = enterPlayerTurnWithDefaults(run.activeBattle!, {
      leo: 'quick_jab',
      maya: 'shield_wall',
      sam: 'smoke_bomb',
    });

    battle = executePlayerAction(battle, 'leo', 0);
    battle = executePlayerAction(battle, 'maya', 1);
    battle = executePlayerAction(battle, 'sam', 2);

    expect(shouldAutoEndPlayerTurn(battle, false)).toBe(false);
    expect(battle.phase).toBe('PLAYER_TURN');
    expect(canUndoPlayerAction(battle)).toBe(true);
  });

  it('auto-ends turn after the 3rd living kid acts when enabled and advances to Round 2', () => {
    const run = createInitialRun();
    let battle = enterPlayerTurnWithDefaults(run.activeBattle!, {
      leo: 'quick_jab',
      maya: 'shield_wall',
      sam: 'smoke_bomb',
    });

    battle = executePlayerAction(battle, 'leo', 0);
    expect(shouldAutoEndPlayerTurn(battle, true)).toBe(false);

    battle = executePlayerAction(battle, 'maya', 1);
    expect(shouldAutoEndPlayerTurn(battle, true)).toBe(false);

    battle = executePlayerAction(battle, 'sam', 2);
    expect(shouldAutoEndPlayerTurn(battle, true)).toBe(true);

    const nextRound = executeEnemyTurn(battle);
    expect(nextRound.round).toBe(2);
    expect(nextRound.phase).toBe('CARD_PICK');
  });

  it('auto-ends turn when the last living kid uses a shield card on an ally or self', () => {
    const run = createInitialRun();
    let allyShieldBattle = enterPlayerTurnWithDefaults(run.activeBattle!, {
      leo: 'quick_jab',
      maya: 'lunch_tray_guard',
      sam: 'smoke_bomb',
    });

    allyShieldBattle = executePlayerAction(allyShieldBattle, 'leo', 0);
    allyShieldBattle = executePlayerAction(allyShieldBattle, 'sam', 1);
    expect(shouldAutoEndPlayerTurn(allyShieldBattle, true)).toBe(false);

    allyShieldBattle = executePlayerAction(allyShieldBattle, 'maya', 0);
    expect(shouldAutoEndPlayerTurn(allyShieldBattle, true)).toBe(true);

    let selfShieldBattle = enterPlayerTurnWithDefaults(createInitialRun().activeBattle!, {
      leo: 'quick_jab',
      maya: 'lunch_tray_guard',
      sam: 'smoke_bomb',
    });

    selfShieldBattle = executePlayerAction(selfShieldBattle, 'leo', 0);
    selfShieldBattle = executePlayerAction(selfShieldBattle, 'sam', 1);
    selfShieldBattle = executePlayerAction(selfShieldBattle, 'maya', 1);
    expect(shouldAutoEndPlayerTurn(selfShieldBattle, true)).toBe(true);
  });

  it('auto-ends turn once remaining living kids act when 1 or 2 kids are already knocked out', () => {
    const run = createInitialRun();
    let twoLivingBattle = enterPlayerTurnWithDefaults(run.activeBattle!, {
      leo: 'quick_jab',
      maya: 'shield_wall',
      sam: 'smoke_bomb',
    });
    twoLivingBattle = {
      ...twoLivingBattle,
      playerSlots: twoLivingBattle.playerSlots.map((s) =>
        s.kidId === 'sam' ? { ...s, currentHp: 0, isKnockedOut: true } : s
      ),
    };

    twoLivingBattle = executePlayerAction(twoLivingBattle, 'leo', 0);
    expect(shouldAutoEndPlayerTurn(twoLivingBattle, true)).toBe(false);

    twoLivingBattle = executePlayerAction(twoLivingBattle, 'maya', 1);
    expect(shouldAutoEndPlayerTurn(twoLivingBattle, true)).toBe(true);

    let oneLivingBattle = enterPlayerTurnWithDefaults(createInitialRun().activeBattle!, {
      leo: 'quick_jab',
      maya: 'shield_wall',
      sam: 'smoke_bomb',
    });
    oneLivingBattle = {
      ...oneLivingBattle,
      playerSlots: oneLivingBattle.playerSlots.map((s) =>
        s.kidId !== 'leo' ? { ...s, currentHp: 0, isKnockedOut: true } : s
      ),
    };

    oneLivingBattle = executePlayerAction(oneLivingBattle, 'leo', 0);
    expect(shouldAutoEndPlayerTurn(oneLivingBattle, true)).toBe(true);
  });

  it('does not auto-end turn when the last action wins the battle', () => {
    const run = createInitialRun();
    let battle = enterPlayerTurnWithDefaults(run.activeBattle!, {
      leo: 'strike_vanguard',
      maya: 'shield_wall',
      sam: 'smoke_bomb',
    });
    battle = {
      ...battle,
      enemySlots: battle.enemySlots.map((e, idx) =>
        idx === 0 ? { ...e, currentHp: 1 } : { ...e, currentHp: 0, isKnockedOut: true }
      ),
      playerSlots: battle.playerSlots.map((p) =>
        p.kidId === 'leo' ? p : { ...p, hasActed: true, order: 1 }
      ),
    };

    battle = executePlayerAction(battle, 'leo', 0);
    expect(battle.winner).toBe('PLAYER');
    expect(battle.phase).toBe('RESOLUTION');
    expect(shouldAutoEndPlayerTurn(battle, true)).toBe(false);
  });

  it('handles self-KO via REVENGE for defeat, remaining un-acted allies, and all-acted allies', () => {
    const makeRevengeEnemy = (battle: BattleState): BattleState => ({
      ...battle,
      enemySlots: battle.enemySlots.map((e, idx) =>
        idx === 0 ? { ...e, cardId: 'counter_stance', currentHp: 10, baseDef: 10 } : e
      ),
    });

    let defeatBattle = makeRevengeEnemy(
      enterPlayerTurnWithDefaults(createInitialRun().activeBattle!, {
        leo: 'quick_jab',
        maya: 'shield_wall',
        sam: 'smoke_bomb',
      })
    );
    defeatBattle = {
      ...defeatBattle,
      playerSlots: defeatBattle.playerSlots.map((p) =>
        p.kidId === 'leo'
          ? { ...p, currentHp: 1 }
          : { ...p, currentHp: 0, isKnockedOut: true }
      ),
    };
    defeatBattle = executePlayerAction(defeatBattle, 'leo', 0);
    expect(defeatBattle.winner).toBe('ENEMY');
    expect(shouldAutoEndPlayerTurn(defeatBattle, true)).toBe(false);

    let unactedAllyBattle = makeRevengeEnemy(
      enterPlayerTurnWithDefaults(createInitialRun().activeBattle!, {
        leo: 'quick_jab',
        maya: 'shield_wall',
        sam: 'smoke_bomb',
      })
    );
    unactedAllyBattle = {
      ...unactedAllyBattle,
      playerSlots: unactedAllyBattle.playerSlots.map((p) =>
        p.kidId === 'leo'
          ? { ...p, hasActed: true, order: 1 }
          : p.kidId === 'maya'
            ? { ...p, currentHp: 1 }
            : p
      ),
    };
    unactedAllyBattle = executePlayerAction(unactedAllyBattle, 'maya', 0);
    expect(unactedAllyBattle.playerSlots[1].isKnockedOut).toBe(true);
    expect(unactedAllyBattle.winner).toBeNull();
    expect(shouldAutoEndPlayerTurn(unactedAllyBattle, true)).toBe(false);

    let allActedAfterSelfKoBattle = makeRevengeEnemy(
      enterPlayerTurnWithDefaults(createInitialRun().activeBattle!, {
        leo: 'quick_jab',
        maya: 'shield_wall',
        sam: 'smoke_bomb',
      })
    );
    allActedAfterSelfKoBattle = {
      ...allActedAfterSelfKoBattle,
      playerSlots: allActedAfterSelfKoBattle.playerSlots.map((p) =>
        p.kidId === 'leo'
          ? { ...p, hasActed: true, order: 1 }
          : p.kidId === 'maya'
            ? { ...p, currentHp: 0, isKnockedOut: true }
            : { ...p, currentHp: 1 }
      ),
    };
    allActedAfterSelfKoBattle = executePlayerAction(allActedAfterSelfKoBattle, 'sam', 0);
    expect(allActedAfterSelfKoBattle.playerSlots[2].isKnockedOut).toBe(true);
    expect(allActedAfterSelfKoBattle.winner).toBeNull();
    expect(shouldAutoEndPlayerTurn(allActedAfterSelfKoBattle, true)).toBe(true);
  });

  it('returns false outside PLAYER_TURN and when zero living players exist', () => {
    const cardPickBattle = createInitialRun().activeBattle!;
    expect(shouldAutoEndPlayerTurn(cardPickBattle, true)).toBe(false);

    const playerTurnBattle = enterPlayerTurnWithDefaults(cardPickBattle);
    const enemyTurnBattle = beginEnemyTurn(playerTurnBattle);
    expect(shouldAutoEndPlayerTurn(enemyTurnBattle, true)).toBe(false);

    const resolutionBattle: BattleState = {
      ...playerTurnBattle,
      phase: 'RESOLUTION',
      winner: 'PLAYER',
    };
    expect(shouldAutoEndPlayerTurn(resolutionBattle, true)).toBe(false);

    const zeroLivingBattle: BattleState = {
      ...playerTurnBattle,
      playerSlots: playerTurnBattle.playerSlots.map((p) => ({
        ...p,
        currentHp: 0,
        isKnockedOut: true,
      })),
    };
    expect(shouldAutoEndPlayerTurn(zeroLivingBattle, true)).toBe(false);
  });

  it('stays false across undo before the last action and triggers once all living kids act', () => {
    let battle = enterPlayerTurnWithDefaults(createInitialRun().activeBattle!, {
      leo: 'quick_jab',
      maya: 'shield_wall',
      sam: 'smoke_bomb',
    });

    battle = executePlayerAction(battle, 'leo', 0);
    battle = executePlayerAction(battle, 'maya', 1);
    expect(shouldAutoEndPlayerTurn(battle, true)).toBe(false);

    battle = undoLastPlayerAction(battle);
    expect(shouldAutoEndPlayerTurn(battle, true)).toBe(false);

    battle = executePlayerAction(battle, 'sam', 2);
    expect(shouldAutoEndPlayerTurn(battle, true)).toBe(false);

    battle = executePlayerAction(battle, 'maya', 1);
    expect(shouldAutoEndPlayerTurn(battle, true)).toBe(true);
  });
});

describe('Homeroom Heroes — Portable Run State & Overworld Manager', () => {
  it('serializes and deserializes the entire run state with 100% integrity', () => {
    const initialRun = createInitialRun();
    const jsonStr = serializeRun(initialRun);

    const restoredRun = deserializeRun(jsonStr);
    expect(restoredRun.runId).toBe(initialRun.runId);
    expect(restoredRun.currentEncounterIndex).toBe(0);
    expect(restoredRun.squad).toHaveLength(3);
    expect(restoredRun.activeBattle?.round).toBe(1);
    expect(restoredRun.activeBattle?.playerSlots).toHaveLength(3);
    expect(restoredRun.overworld).toEqual(initialRun.overworld);
  });

  it('generates booster packs and applies draft picks to upgrade decks', () => {
    const run = createOverworldRun();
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

  it('launches any campus encounter freely and completes run when Principal is defeated', () => {
    let run = createOverworldRun();
    expect(run.activeBattle).toBeNull();
    expect(run.isRunComplete).toBe(false);

    run = startEncounterByNodeId(run, 'node_math_olympians');
    expect(run.currentEncounterIndex).toBe(1);
    expect(ENCOUNTER_CATALOG[1].name).toBe('Math Olympians');
    expect(run.activeBattle).not.toBeNull();

    run = enterBoosterDraft(run);
    expect(run.overworld.defeatedNodeIds).toContain('node_math_olympians');
    run = completeDraftAndReturnToOverworld(run, []);
    expect(run.activeBattle).toBeNull();

    run = startEncounterByNodeId(run, 'node_administration');
    expect(run.currentEncounterIndex).toBe(3);
    expect(ENCOUNTER_CATALOG[3].name).toBe('The Administration');
    expect(run.isRunComplete).toBe(false);

    run = enterBoosterDraft(run);
    expect(run.isRunComplete).toBe(true);
  });

  it('persists booster pack draft choices, returns to overworld, and retries encounters cleanly', () => {
    const run = startEncounterByNodeId(createOverworldRun(), 'node_hallway_patrol');
    const draftRun = enterBoosterDraft(run);
    expect(draftRun.activeBattle).toBeNull();
    expect(draftRun.pendingBoosterPack).not.toBeNull();
    expect(draftRun.pendingBoosterPack!['leo']).toHaveLength(3);
    expect(draftRun.pendingBoosterPack!['leo']).not.toContain('principal_expulsion');

    const pickedId = draftRun.pendingBoosterPack!['leo'][0];
    const replacedId = draftRun.squad[0].deck[0];
    const campusRun = completeDraftAndReturnToOverworld(
      draftRun,
      [{ kidId: 'leo', newCardId: pickedId, replacedCardId: replacedId }],
      { leo: pickedId, maya: draftRun.squad[1].deck[1], sam: draftRun.squad[2].deck[0] }
    );

    expect(campusRun.pendingBoosterPack).toBeNull();
    expect(campusRun.activeBattle).toBeNull();
    expect(campusRun.squad[0].activeCardId).toBe(pickedId);

    const nextBattleRun = startEncounterByNodeId(campusRun, 'node_math_olympians');
    expect(nextBattleRun.currentEncounterIndex).toBe(1);
    expect(nextBattleRun.activeBattle!.playerSlots[0].cardId).toBe(pickedId);

    nextBattleRun.activeBattle!.playerSlots[0].currentHp = 4;
    const retried = retryCurrentEncounter(nextBattleRun);
    expect(retried.currentEncounterIndex).toBe(1);
    expect(retried.activeBattle!.round).toBe(1);
    expect(retried.activeBattle!.playerSlots[0].currentHp).toBe(
      retried.activeBattle!.playerSlots[0].baseDef
    );
    expect(retried.squad[0].activeCardId).toBe(pickedId);
  });
});
