import { describe, it, expect } from 'vitest';
import {
  selectRoundCard,
  confirmRoundCardSelections,
  executePlayerAction,
  canUndoPlayerAction,
  undoLastPlayerAction,
  shouldAutoEndPlayerTurn,
  beginEnemyTurn,
  executeEnemyTurn,
} from '../src/engine/battleEngine';
import type { BattleState } from '../src/models/types';
import {
  createInitialRun as createOverworldRun,
  startCurrentEncounter,
} from '../src/engine/runManager';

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

describe('Player Action Undo', () => {
  it('reverts KOs, buffs, debuffs, logs, and action order deterministically and guards non-PLAYER_TURN phases', () => {
    const cardPickBattle = createInitialRun().activeBattle!;
    expect(canUndoPlayerAction(cardPickBattle)).toBe(false);

    const initial = enterPlayerTurnWithDefaults(cardPickBattle, {
      leo: 'rally_shout',
      maya: 'pocket_sand',
      sam: 'distraction_glare',
    });
    expect(canUndoPlayerAction(initial)).toBe(false);
    const initialLogLength = initial.combatLog.length;
    const enemy1OriginalAtk = initial.enemySlots[1].currentAtk;

    const afterLeo = executePlayerAction(initial, 'leo', 0);
    expect(canUndoPlayerAction(afterLeo)).toBe(true);
    expect(afterLeo.roundHistory).toHaveLength(1);
    expect(afterLeo.pendingPlayerAtkBuff).toBe(2);

    const afterMaya = executePlayerAction(afterLeo, 'maya', 1);
    expect(afterMaya.roundHistory).toHaveLength(2);
    expect(afterMaya.playerActionsTaken).toBe(2);
    expect(afterMaya.pendingPlayerAtkBuff).toBe(0);
    expect(afterMaya.enemySlots[1].isKnockedOut).toBe(false);
    expect(afterMaya.enemySlots[1].roundAtkModifier).toBe(-2);
    expect(afterMaya.enemySlots[1].currentAtk).toBeLessThan(enemy1OriginalAtk);

    const undoneMaya = undoLastPlayerAction(afterMaya);
    expect(canUndoPlayerAction(undoneMaya)).toBe(true);
    expect(undoneMaya.roundHistory).toHaveLength(1);
    expect(undoneMaya.playerActionsTaken).toBe(1);
    expect(undoneMaya.pendingPlayerAtkBuff).toBe(2);
    expect(undoneMaya.enemySlots[1].currentHp).toBe(undoneMaya.enemySlots[1].baseDef);
    expect(undoneMaya.enemySlots[1].roundAtkModifier).toBe(0);
    expect(undoneMaya.enemySlots[1].currentAtk).toBe(enemy1OriginalAtk);
    expect(undoneMaya.playerSlots[1].hasActed).toBe(false);
    expect(undoneMaya.combatLog).toHaveLength(afterLeo.combatLog.length);

    const afterSamSecond = executePlayerAction(undoneMaya, 'sam', 1);
    expect(afterSamSecond.playerSlots[2].order).toBe(2);
    expect(afterSamSecond.playerSlots[2].currentAtk).toBe(6);
    expect(afterSamSecond.pendingPlayerAtkBuff).toBe(0);

    const backToStart = undoLastPlayerAction(undoLastPlayerAction(afterSamSecond));
    expect(canUndoPlayerAction(backToStart)).toBe(false);
    expect(backToStart.roundHistory).toHaveLength(0);
    expect(backToStart.playerActionsTaken).toBe(0);
    expect(backToStart.combatLog).toHaveLength(initialLogLength);
    expect(backToStart.playerSlots[0].drawPile).not.toBe(
      afterLeo.roundHistory[0].playerSlots[0].drawPile
    );

    const inEnemyTurn = beginEnemyTurn(afterLeo);
    expect(canUndoPlayerAction(inEnemyTurn)).toBe(false);
    expect(undoLastPlayerAction(inEnemyTurn)).toBe(inEnemyTurn);

    const wonBattle: BattleState = {
      ...afterLeo,
      phase: 'RESOLUTION',
      winner: 'PLAYER',
    };
    expect(canUndoPlayerAction(wonBattle)).toBe(false);
    expect(undoLastPlayerAction(wonBattle)).toBe(wonBattle);
  });

  it('restores a knocked-out enemy and its original action order on undo', () => {
    const initial = enterPlayerTurnWithDefaults(createInitialRun().activeBattle!, {
      leo: 'strike_vanguard',
      maya: 'shield_wall',
      sam: 'distraction_glare',
    });

    const afterKo = executePlayerAction(initial, 'leo', 0);
    expect(afterKo.enemySlots[0].isKnockedOut).toBe(true);
    expect(afterKo.enemySlots[0].currentHp).toBe(0);

    const undone = undoLastPlayerAction(afterKo);
    expect(undone.enemySlots[0].isKnockedOut).toBe(false);
    expect(undone.enemySlots[0].currentHp).toBe(undone.enemySlots[0].baseDef);
    expect(undone.enemySlots[0].order).toBe(1);
    expect(undone.playerSlots[0].hasActed).toBe(false);
  });
});

describe('Auto-End Player Turn', () => {
  it('returns false when disabled even after all living kids act', () => {
    let battle = enterPlayerTurnWithDefaults(createInitialRun().activeBattle!, {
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

  it('triggers after the last living kid attacks or shields (ally or self) and advances cleanly', () => {
    let battle = enterPlayerTurnWithDefaults(createInitialRun().activeBattle!, {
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

    let allyShieldBattle = enterPlayerTurnWithDefaults(createInitialRun().activeBattle!, {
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

  it('triggers once remaining living kids act when 1 or 2 kids are already knocked out', () => {
    let twoLivingBattle = enterPlayerTurnWithDefaults(createInitialRun().activeBattle!, {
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

  it('does not trigger on a winning action, outside PLAYER_TURN, or with zero living players', () => {
    const cardPickBattle = createInitialRun().activeBattle!;
    expect(shouldAutoEndPlayerTurn(cardPickBattle, true)).toBe(false);

    let winningBattle = enterPlayerTurnWithDefaults(cardPickBattle, {
      leo: 'strike_vanguard',
      maya: 'shield_wall',
      sam: 'smoke_bomb',
    });
    const enemyTurnBattle = beginEnemyTurn(winningBattle);
    expect(shouldAutoEndPlayerTurn(enemyTurnBattle, true)).toBe(false);

    const zeroLivingBattle: BattleState = {
      ...winningBattle,
      playerSlots: winningBattle.playerSlots.map((p) => ({
        ...p,
        currentHp: 0,
        isKnockedOut: true,
      })),
    };
    expect(shouldAutoEndPlayerTurn(zeroLivingBattle, true)).toBe(false);

    winningBattle = {
      ...winningBattle,
      enemySlots: winningBattle.enemySlots.map((e, idx) =>
        idx === 0 ? { ...e, currentHp: 1 } : { ...e, currentHp: 0, isKnockedOut: true }
      ),
      playerSlots: winningBattle.playerSlots.map((p) =>
        p.kidId === 'leo' ? p : { ...p, hasActed: true, order: 1 }
      ),
    };
    winningBattle = executePlayerAction(winningBattle, 'leo', 0);
    expect(winningBattle.winner).toBe('PLAYER');
    expect(shouldAutoEndPlayerTurn(winningBattle, true)).toBe(false);
  });

  it('handles self-KO via REVENGE across defeat, unacted allies, and all-acted allies', () => {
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
