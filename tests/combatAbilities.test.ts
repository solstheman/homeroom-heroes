import { describe, it, expect } from 'vitest';
import {
  initBattle,
  selectRoundCard,
  confirmRoundCardSelections,
  executePlayerAction,
  generateEnemyPlan,
  getEnemyIntentInfo,
  beginEnemyTurn,
  executeSingleEnemyAction,
  finishEnemyTurn,
  executeEnemyTurn,
  applyImmediateKnockouts,
  evaluateBattleWinner,
} from '../src/engine/battleEngine';
import type {
  BattleState,
  EncounterDefinition,
  SquadMember,
} from '../src/models/types';

function makeSquad(
  cards: [string, string, string],
  hp: [number, number, number] = [12, 12, 12]
): SquadMember[] {
  const ids = ['leo', 'maya', 'sam'] as const;
  const names = ['Leo', 'Maya', 'Sam'] as const;
  return ids.map((kidId, idx) => {
    const deck = Array.from(
      new Set([
        cards[idx],
        'whistle_blow',
        'detention_slip',
        'pythagoras_strike',
        'wet_willie',
      ])
    );
    return {
      kidId,
      name: names[idx],
      baseDef: hp[idx],
      deck,
      activeCardId: cards[idx],
    };
  });
}

function makeEncounter(
  cards: [string, string, string],
  hp: [number, number, number] = [12, 12, 12]
): EncounterDefinition {
  const names = ['Enemy A', 'Enemy B', 'Enemy C'] as const;
  return {
    id: 'test_encounter',
    stage: 1,
    name: 'Test Encounter',
    subtitle: 'Combat Lab',
    description: 'Controlled test encounter.',
    enemies: cards.map((cardId, idx) => ({
      kidId: `enemy_${idx}`,
      name: names[idx],
      baseDef: hp[idx],
      cardId,
    })),
  };
}

function pickAndConfirm(
  state: BattleState,
  overrides: Partial<Record<string, string>> = {}
): BattleState {
  let working: BattleState = {
    ...state,
    playerSlots: state.playerSlots.map((slot) => {
      if (slot.isKnockedOut) return slot;
      const overrideId = overrides[slot.kidId];
      if (!overrideId || slot.drawnCardIds.includes(overrideId)) {
        return slot;
      }
      const fallback = slot.drawnCardIds[1] ?? slot.deck.find((c) => c !== overrideId) ?? overrideId;
      return {
        ...slot,
        drawnCardIds: [overrideId, fallback],
      };
    }),
  };

  for (const slot of working.playerSlots) {
    if (!slot.isKnockedOut) {
      const choice = overrides[slot.kidId] ?? slot.drawnCardIds[0];
      working = selectRoundCard(working, slot.kidId, choice);
    }
  }

  return confirmRoundCardSelections(working);
}

function startPlayerTurn(
  playerCards: [string, string, string],
  enemyCards: [string, string, string],
  options: {
    playerHp?: [number, number, number];
    enemyHp?: [number, number, number];
  } = {}
): BattleState {
  const squad = makeSquad(playerCards, options.playerHp ?? [12, 12, 12]);
  const encounter = makeEncounter(enemyCards, options.enemyHp ?? [12, 12, 12]);
  const initial = initBattle(squad, encounter);
  return pickAndConfirm(initial, {
    leo: playerCards[0],
    maya: playerCards[1],
    sam: playerCards[2],
  });
}

describe('ORDER_BONUS (BUFF_ATK)', () => {
  it('triggers order 1 bonus for strike_vanguard and walkman_blast only when acting 1st', () => {
    const firstState = startPlayerTurn(
      ['strike_vanguard', 'walkman_blast', 'whistle_blow'],
      ['whistle_blow', 'whistle_blow', 'whistle_blow'],
      { enemyHp: [20, 20, 20] }
    );

    const afterFirst = executePlayerAction(firstState, 'leo', 0);
    expect(afterFirst.playerSlots[0].order).toBe(1);
    expect(afterFirst.playerSlots[0].currentAtk).toBe(5);
    expect(afterFirst.enemySlots[0].currentHp).toBe(15);

    const afterSecond = executePlayerAction(afterFirst, 'maya', 1);
    expect(afterSecond.playerSlots[1].order).toBe(2);
    expect(afterSecond.playerSlots[1].currentAtk).toBe(3);
    expect(afterSecond.enemySlots[1].currentHp).toBe(17);

    const walkmanFirst = executePlayerAction(firstState, 'maya', 0);
    expect(walkmanFirst.playerSlots[1].order).toBe(1);
    expect(walkmanFirst.playerSlots[1].currentAtk).toBe(6);
    expect(walkmanFirst.enemySlots[0].currentHp).toBe(14);

    const afterThirdSetup = executePlayerAction(
      executePlayerAction(firstState, 'sam', 0),
      'maya',
      1
    );
    const leoThird = executePlayerAction(afterThirdSetup, 'leo', 2);
    expect(leoThird.playerSlots[0].order).toBe(3);
    expect(leoThird.playerSlots[0].currentAtk).toBe(3);
    expect(leoThird.enemySlots[2].currentHp).toBe(17);
  });

  it('triggers order 2 bonus for distraction_glare only when acting 2nd, including after a shield action', () => {
    const state = startPlayerTurn(
      ['lunch_tray_guard', 'distraction_glare', 'whistle_blow'],
      ['whistle_blow', 'whistle_blow', 'whistle_blow'],
      { enemyHp: [20, 20, 20] }
    );

    const glareFirst = executePlayerAction(state, 'maya', 0);
    expect(glareFirst.playerSlots[1].order).toBe(1);
    expect(glareFirst.playerSlots[1].currentAtk).toBe(2);
    expect(glareFirst.enemySlots[0].currentHp).toBe(18);

    const afterShield = executePlayerAction(state, 'leo', 0);
    const glareSecond = executePlayerAction(afterShield, 'maya', 0);
    expect(glareSecond.playerSlots[1].order).toBe(2);
    expect(glareSecond.playerSlots[1].currentAtk).toBe(4);
    expect(glareSecond.enemySlots[0].currentHp).toBe(16);

    const afterTwo = executePlayerAction(afterShield, 'sam', 1);
    const glareThird = executePlayerAction(afterTwo, 'maya', 2);
    expect(glareThird.playerSlots[1].order).toBe(3);
    expect(glareThird.playerSlots[1].currentAtk).toBe(2);
    expect(glareThird.enemySlots[2].currentHp).toBe(18);
  });

  it('applies enemy ORDER_BONUS when assigned order 1 and shifts order 1 down when slot 0 is KO', () => {
    const initial = initBattle(
      makeSquad(['whistle_blow', 'whistle_blow', 'whistle_blow']),
      makeEncounter(['hall_pass_check', 'rapid_calculation', 'vp_discipline'])
    );
    expect(initial.enemySlots[0].order).toBeNull();
    expect(initial.enemySlots[0].currentAtk).toBe(3);

    const turn1 = pickAndConfirm(initial, {
      leo: 'whistle_blow',
      maya: 'whistle_blow',
      sam: 'whistle_blow',
    });
    expect(turn1.enemySlots[0].order).toBe(1);
    expect(turn1.enemySlots[0].currentAtk).toBe(4);
    expect(turn1.enemySlots[1].order).toBe(2);
    expect(turn1.enemySlots[1].currentAtk).toBe(3);
    expect(turn1.enemySlots[2].order).toBe(3);
    expect(turn1.enemySlots[2].currentAtk).toBe(4);

    const withSlot0Ko: BattleState = {
      ...turn1,
      enemySlots: turn1.enemySlots.map((slot, idx) =>
        idx === 0 ? { ...slot, currentHp: 0, isKnockedOut: true } : slot
      ),
    };
    const replanned = generateEnemyPlan(withSlot0Ko);
    expect(replanned.enemySlots[0].order).toBeNull();
    expect(replanned.enemySlots[1].order).toBe(1);
    expect(replanned.enemySlots[1].currentAtk).toBe(5);
    expect(replanned.enemySlots[2].order).toBe(2);
    expect(replanned.enemySlots[2].currentAtk).toBe(4);
  });
});

describe('EXECUTE_BONUS', () => {
  it('deals bonus damage only when target currentHp is strictly below baseDef', () => {
    const state = startPlayerTurn(
      ['hallway_tackle', 'whistle_blow', 'rubber_band_snap'],
      ['whistle_blow', 'whistle_blow', 'whistle_blow'],
      { enemyHp: [15, 15, 15] }
    );

    const hitFull = executePlayerAction(state, 'leo', 0);
    expect(hitFull.enemySlots[0].currentHp).toBe(11);
    const fullTriggers = (hitFull.events ?? []).filter(
      (e) => e.type === 'PASSIVE_TRIGGER'
    );
    expect(fullTriggers).toHaveLength(0);

    const chipped = executePlayerAction(state, 'maya', 1);
    expect(chipped.enemySlots[1].currentHp).toBe(13);
    const hitDamaged = executePlayerAction(chipped, 'leo', 1);
    expect(hitDamaged.enemySlots[1].currentHp).toBe(7);
    const damagedTriggers = (hitDamaged.events ?? []).filter(
      (e) => e.type === 'PASSIVE_TRIGGER'
    );
    expect(damagedTriggers).toHaveLength(1);
    expect(damagedTriggers[0].description).toContain('Piledriver');
  });

  it('evaluates EXECUTE_BONUS against currentHp even when target has shieldTokens', () => {
    const base = startPlayerTurn(
      ['hallway_tackle', 'whistle_blow', 'whistle_blow'],
      ['whistle_blow', 'whistle_blow', 'whistle_blow'],
      { enemyHp: [12, 12, 12] }
    );
    const shieldedState: BattleState = {
      ...base,
      enemySlots: base.enemySlots.map((slot, idx) => {
        if (idx === 0) return { ...slot, currentHp: 12, shieldTokens: 2 };
        if (idx === 1) return { ...slot, currentHp: 11, shieldTokens: 2 };
        return slot;
      }),
    };

    const vsFullShielded = executePlayerAction(shieldedState, 'leo', 0);
    expect(vsFullShielded.enemySlots[0].shieldTokens).toBe(0);
    expect(vsFullShielded.enemySlots[0].currentHp).toBe(10);

    const vsDamagedShielded = executePlayerAction(shieldedState, 'leo', 1);
    expect(vsDamagedShielded.enemySlots[1].shieldTokens).toBe(0);
    expect(vsDamagedShielded.enemySlots[1].currentHp).toBe(7);
  });

  it('applies enemy EXECUTE_BONUS and reflects it in getEnemyIntentInfo', () => {
    const base = startPlayerTurn(
      ['whistle_blow', 'whistle_blow', 'whistle_blow'],
      ['locker_slam', 'whistle_blow', 'whistle_blow'],
      { playerHp: [12, 12, 12] }
    );

    expect(getEnemyIntentInfo(base, 0)?.projectedDamage).toBe(4);

    const damagedPlayerState: BattleState = {
      ...base,
      playerSlots: base.playerSlots.map((slot, idx) =>
        idx === 0 ? { ...slot, currentHp: 11 } : slot
      ),
    };
    const replanned = generateEnemyPlan(damagedPlayerState);
    expect(getEnemyIntentInfo(replanned, 0)?.effectiveTargetIndex).toBe(0);
    expect(getEnemyIntentInfo(replanned, 0)?.projectedDamage).toBe(6);

    const afterEnemy0 = executeSingleEnemyAction(beginEnemyTurn(replanned), 0);
    expect(afterEnemy0.playerSlots[0].currentHp).toBe(5);
  });
});

describe('PRISTINE_BONUS', () => {
  it('deals bonus damage when attacker currentHp >= baseDef and not when damaged', () => {
    const state = startPlayerTurn(
      ['binder_bash', 'dodgeball_curve', 'whistle_blow'],
      ['whistle_blow', 'whistle_blow', 'whistle_blow'],
      { playerHp: [10, 10, 10], enemyHp: [20, 20, 20] }
    );

    const fullHit = executePlayerAction(state, 'leo', 0);
    expect(fullHit.enemySlots[0].currentHp).toBe(15);
    expect(
      (fullHit.events ?? []).some((e) => e.type === 'PASSIVE_TRIGGER')
    ).toBe(true);

    const damagedAttacker: BattleState = {
      ...state,
      playerSlots: state.playerSlots.map((slot, idx) =>
        idx === 0
          ? { ...slot, currentHp: 9 }
          : idx === 1
            ? { ...slot, currentHp: 12 }
            : slot
      ),
    };

    const damagedHit = executePlayerAction(damagedAttacker, 'leo', 0);
    expect(damagedHit.enemySlots[0].currentHp).toBe(17);
    expect(
      (damagedHit.events ?? []).some((e) => e.type === 'PASSIVE_TRIGGER')
    ).toBe(false);

    const overhealedHit = executePlayerAction(damagedAttacker, 'maya', 1);
    expect(overhealedHit.enemySlots[1].currentHp).toBe(14);
  });

  it('preserves PRISTINE_BONUS when incoming damage is fully absorbed by shields and works for enemies', () => {
    const state = startPlayerTurn(
      ['binder_bash', 'lunch_tray_guard', 'whistle_blow'],
      ['whistle_blow', 'binder_bash', 'whistle_blow'],
      { playerHp: [12, 12, 12], enemyHp: [15, 15, 15] }
    );

    expect(getEnemyIntentInfo(state, 1)?.projectedDamage).toBe(5);

    const shielded = executePlayerAction(state, 'maya', 0);
    const enemyTurn = beginEnemyTurn(shielded);
    const afterEnemy0 = executeSingleEnemyAction(enemyTurn, 0);
    expect(afterEnemy0.playerSlots[0].currentHp).toBe(12);
    expect(afterEnemy0.playerSlots[0].shieldTokens).toBe(1);

    const afterEnemy1 = executeSingleEnemyAction(afterEnemy0, 1);
    expect(afterEnemy1.playerSlots[0].currentHp).toBe(8);

    const round2 = pickAndConfirm(finishEnemyTurn(afterEnemy0), {
      leo: 'binder_bash',
      maya: 'whistle_blow',
      sam: 'whistle_blow',
    });
    const round2Hit = executePlayerAction(round2, 'leo', 1);
    expect(round2Hit.enemySlots[1].currentHp).toBe(10);
    expect(getEnemyIntentInfo(round2Hit, 1)?.projectedDamage).toBe(3);
  });
});

describe('LIGHTNING_STRIKE', () => {
  it('adds guaranteed bonus damage across quick_jab, prank_caller, and gel_pen_barrage', () => {
    const state = startPlayerTurn(
      ['quick_jab', 'prank_caller', 'gel_pen_barrage'],
      ['whistle_blow', 'whistle_blow', 'whistle_blow'],
      { enemyHp: [20, 20, 20] }
    );

    const s1 = executePlayerAction(state, 'leo', 0);
    expect(s1.enemySlots[0].currentHp).toBe(17);

    const s2 = executePlayerAction(s1, 'maya', 1);
    expect(s2.enemySlots[1].currentHp).toBe(16);

    const s3 = executePlayerAction(s2, 'sam', 2);
    expect(s3.enemySlots[2].currentHp).toBe(15);
  });

  it('works for enemies and combines with damage reduction and shields', () => {
    const state = startPlayerTurn(
      ['calculating_block', 'smoke_bomb', 'whistle_blow'],
      ['quick_jab', 'prank_caller', 'whistle_blow'],
      { playerHp: [15, 15, 15], enemyHp: [15, 15, 15] }
    );

    expect(getEnemyIntentInfo(state, 0)?.projectedDamage).toBe(2);
    expect(getEnemyIntentInfo(state, 1)?.projectedDamage).toBe(3);

    const withShield: BattleState = {
      ...state,
      playerSlots: state.playerSlots.map((slot, idx) =>
        idx === 0 ? { ...slot, shieldTokens: 2 } : slot
      ),
    };
    const afterE0 = executeSingleEnemyAction(beginEnemyTurn(withShield), 0);
    expect(afterE0.playerSlots[0].shieldTokens).toBe(0);
    expect(afterE0.playerSlots[0].currentHp).toBe(15);

    const afterE1 = executeSingleEnemyAction(afterE0, 1);
    expect(afterE1.playerSlots[0].currentHp).toBe(12);
  });
});

describe('DEBUFF_TARGET_ATK', () => {
  it('reduces target roundAtkModifier and currentAtk, clamps at minimum 1, and resets next round', () => {
    const state = startPlayerTurn(
      ['pocket_sand', 'pocket_sand', 'whistle_blow'],
      ['locker_slam', 'whistle_blow', 'protractor_ward'],
      { playerHp: [20, 20, 20], enemyHp: [20, 20, 20] }
    );

    const afterHit0 = executePlayerAction(state, 'leo', 0);
    expect(afterHit0.enemySlots[0].roundAtkModifier).toBe(-2);
    expect(afterHit0.enemySlots[0].currentAtk).toBe(2);
    const debuffEvent = (afterHit0.events ?? []).find(
      (e) => e.type === 'BUFF' && e.amount === -2
    );
    expect(debuffEvent).toBeDefined();
    expect(debuffEvent?.targetSide).toBe('ENEMY');
    expect(debuffEvent?.targetIndex).toBe(0);

    const afterHit1 = executePlayerAction(afterHit0, 'maya', 1);
    expect(afterHit1.enemySlots[1].roundAtkModifier).toBe(-2);
    expect(afterHit1.enemySlots[1].currentAtk).toBe(1);

    const doubleDebuff = executePlayerAction(afterHit0, 'maya', 0);
    expect(doubleDebuff.enemySlots[0].roundAtkModifier).toBe(-4);
    expect(doubleDebuff.enemySlots[0].currentAtk).toBe(1);

    const hitShieldEnemy = executePlayerAction(state, 'leo', 2);
    expect(hitShieldEnemy.enemySlots[2].roundAtkModifier).toBe(-2);
    expect(hitShieldEnemy.enemySlots[2].currentAtk).toBe(0);

    const enemyTurn = beginEnemyTurn(afterHit1);
    const afterEnemy0 = executeSingleEnemyAction(enemyTurn, 0);
    expect(afterEnemy0.playerSlots[0].currentHp).toBe(18);
    const afterEnemy1 = executeSingleEnemyAction(afterEnemy0, 1);
    expect(afterEnemy1.playerSlots[0].currentHp).toBe(17);

    const nextRound = finishEnemyTurn(afterEnemy1);
    expect(nextRound.enemySlots[0].roundAtkModifier).toBe(0);
    expect(nextRound.enemySlots[0].currentAtk).toBe(4);
    expect(nextRound.enemySlots[1].roundAtkModifier).toBe(0);
    expect(nextRound.enemySlots[1].currentAtk).toBe(2);
  });

  it('reduces player ATK when used by an enemy and clamps at 1 before resetting next round', () => {
    const state = startPlayerTurn(
      ['whistle_blow', 'hallway_tackle', 'whistle_blow'],
      ['pocket_sand', 'whistle_blow', 'whistle_blow'],
      { playerHp: [20, 20, 20], enemyHp: [20, 20, 20] }
    );

    const afterEnemy0 = executeSingleEnemyAction(beginEnemyTurn(state), 0);
    expect(afterEnemy0.playerSlots[0].roundAtkModifier).toBe(-2);
    expect(afterEnemy0.playerSlots[0].currentAtk).toBe(1);

    const round2 = finishEnemyTurn(afterEnemy0);
    expect(round2.playerSlots[0].roundAtkModifier).toBe(0);
    expect(round2.playerSlots[0].currentAtk).toBe(2);
  });
});

describe('BUFF_NEXT_ALLY', () => {
  it('transfers pending ATK buff to the next attacking ally and chains across consecutive buffing allies', () => {
    const state = startPlayerTurn(
      ['rally_shout', 'pass_note', 'whistle_blow'],
      ['whistle_blow', 'whistle_blow', 'whistle_blow'],
      { enemyHp: [20, 20, 20] }
    );

    const afterAlly1 = executePlayerAction(state, 'leo', 0);
    expect(afterAlly1.enemySlots[0].currentHp).toBe(18);
    expect(afterAlly1.pendingPlayerAtkBuff).toBe(2);

    const afterAlly2 = executePlayerAction(afterAlly1, 'maya', 1);
    expect(afterAlly2.playerSlots[1].roundAtkModifier).toBe(2);
    expect(afterAlly2.playerSlots[1].currentAtk).toBe(5);
    expect(afterAlly2.enemySlots[1].currentHp).toBe(15);
    expect(afterAlly2.pendingPlayerAtkBuff).toBe(3);

    const afterAlly3 = executePlayerAction(afterAlly2, 'sam', 2);
    expect(afterAlly3.playerSlots[2].roundAtkModifier).toBe(3);
    expect(afterAlly3.playerSlots[2].currentAtk).toBe(5);
    expect(afterAlly3.enemySlots[2].currentHp).toBe(15);
    expect(afterAlly3.pendingPlayerAtkBuff).toBe(0);
  });

  it('stacks additively with existing roundAtkModifier and is not consumed by shield cards', () => {
    const base = startPlayerTurn(
      ['rally_shout', 'lunch_tray_guard', 'whistle_blow'],
      ['whistle_blow', 'whistle_blow', 'whistle_blow'],
      { enemyHp: [20, 20, 20] }
    );
    const withExistingMod: BattleState = {
      ...base,
      playerSlots: base.playerSlots.map((slot, idx) =>
        idx === 2 ? { ...slot, roundAtkModifier: 1, currentAtk: 3 } : slot
      ),
    };

    const afterRally = executePlayerAction(withExistingMod, 'leo', 0);
    expect(afterRally.pendingPlayerAtkBuff).toBe(2);

    const afterShield = executePlayerAction(afterRally, 'maya', 0);
    expect(afterShield.pendingPlayerAtkBuff).toBe(2);
    expect(afterShield.playerSlots[0].shieldTokens).toBe(3);

    const afterFinal = executePlayerAction(afterShield, 'sam', 1);
    expect(afterFinal.pendingPlayerAtkBuff).toBe(0);
    expect(afterFinal.playerSlots[2].roundAtkModifier).toBe(3);
    expect(afterFinal.playerSlots[2].currentAtk).toBe(5);
    expect(afterFinal.enemySlots[1].currentHp).toBe(15);
  });

  it('resets unused pendingPlayerAtkBuff at round end', () => {
    const state = startPlayerTurn(
      ['whistle_blow', 'whistle_blow', 'rally_shout'],
      ['whistle_blow', 'whistle_blow', 'whistle_blow'],
      { playerHp: [20, 20, 20], enemyHp: [20, 20, 20] }
    );

    const afterLast = executePlayerAction(state, 'sam', 0);
    expect(afterLast.pendingPlayerAtkBuff).toBe(2);

    const round2 = executeEnemyTurn(afterLast);
    expect(round2.round).toBe(2);
    expect(round2.pendingPlayerAtkBuff).toBe(0);
  });

  it('works for enemies, skips shielding enemies without consuming, chains, and resets at round end', () => {
    const state = startPlayerTurn(
      ['whistle_blow', 'whistle_blow', 'whistle_blow'],
      ['rally_shout', 'protractor_ward', 'pass_note'],
      { playerHp: [25, 25, 25], enemyHp: [20, 20, 20] }
    );

    let turn = beginEnemyTurn(state);
    turn = executeSingleEnemyAction(turn, 0);
    expect(turn.playerSlots[0].currentHp).toBe(23);
    expect(turn.pendingEnemyAtkBuff).toBe(2);

    turn = executeSingleEnemyAction(turn, 1);
    expect(turn.pendingEnemyAtkBuff).toBe(2);

    turn = executeSingleEnemyAction(turn, 2);
    expect(turn.enemySlots[2].roundAtkModifier).toBe(2);
    expect(turn.enemySlots[2].currentAtk).toBe(5);
    expect(turn.playerSlots[0].currentHp).toBe(18);
    expect(turn.pendingEnemyAtkBuff).toBe(3);

    const round2 = finishEnemyTurn(turn);
    expect(round2.pendingEnemyAtkBuff).toBe(0);
  });
});

describe('TAUNT and PIERCE_TAUNT', () => {
  it('redirects attacks to the first living taunter and stops redirecting once KO', () => {
    const state = startPlayerTurn(
      ['wet_willie', 'wet_willie', 'wet_willie'],
      ['whistle_blow', 'knuckle_crack', 'vp_detention'],
      { enemyHp: [12, 3, 12] }
    );

    const hit0 = executePlayerAction(state, 'leo', 0);
    expect(hit0.enemySlots[0].currentHp).toBe(12);
    expect(hit0.enemySlots[1].currentHp).toBe(0);
    expect(hit0.enemySlots[1].isKnockedOut).toBe(true);
    expect(
      (hit0.events ?? []).some(
        (e) => e.type === 'TAUNT_INTERCEPT' && e.actorIndex === 1
      )
    ).toBe(true);

    const hitAfterFirstTauntKo = executePlayerAction(hit0, 'maya', 0);
    expect(hitAfterFirstTauntKo.enemySlots[0].currentHp).toBe(12);
    expect(hitAfterFirstTauntKo.enemySlots[2].currentHp).toBe(9);
    expect(
      (hitAfterFirstTauntKo.events ?? []).some(
        (e) => e.type === 'TAUNT_INTERCEPT' && e.actorIndex === 2
      )
    ).toBe(true);

    const directTauntHit = executePlayerAction(hitAfterFirstTauntKo, 'sam', 2);
    const interceptsBefore = (hitAfterFirstTauntKo.events ?? []).filter(
      (e) => e.type === 'TAUNT_INTERCEPT'
    ).length;
    const interceptsAfter = (directTauntHit.events ?? []).filter(
      (e) => e.type === 'TAUNT_INTERCEPT'
    ).length;
    expect(interceptsAfter).toBe(interceptsBefore);
    expect(directTauntHit.enemySlots[2].currentHp).toBe(6);

    const noTauntersState: BattleState = {
      ...hit0,
      enemySlots: hit0.enemySlots.map((slot, idx) =>
        idx === 2 ? { ...slot, currentHp: 0, isKnockedOut: true } : slot
      ),
    };
    const unblockedHit = executePlayerAction(noTauntersState, 'maya', 0);
    expect(unblockedHit.enemySlots[0].currentHp).toBe(9);
  });

  it('redirects attacks to first living taunter when targeting a second taunter', () => {
    const state = startPlayerTurn(
      ['wet_willie', 'whistle_blow', 'whistle_blow'],
      ['knuckle_crack', 'whistle_blow', 'vp_detention'],
      { enemyHp: [12, 12, 12] }
    );

    const after = executePlayerAction(state, 'leo', 2);
    expect(after.enemySlots[0].currentHp).toBe(9);
    expect(after.enemySlots[2].currentHp).toBe(12);
    expect(
      (after.events ?? []).some(
        (e) => e.type === 'TAUNT_INTERCEPT' && e.actorIndex === 0
      )
    ).toBe(true);
  });

  it('allows PIERCE_TAUNT to bypass enemy Taunt and player Taunt', () => {
    const state = startPlayerTurn(
      ['focus_lens', 'hall_pass_forgery', 'monkey_bars_drop'],
      ['knuckle_crack', 'whistle_blow', 'whistle_blow'],
      { enemyHp: [12, 12, 12] }
    );

    const afterLeo = executePlayerAction(state, 'leo', 2);
    expect(afterLeo.enemySlots[0].currentHp).toBe(12);
    expect(afterLeo.enemySlots[2].currentHp).toBe(9);
    expect(
      (afterLeo.events ?? []).some((e) => e.type === 'TAUNT_INTERCEPT')
    ).toBe(false);

    const afterMaya = executePlayerAction(afterLeo, 'maya', 1);
    expect(afterMaya.enemySlots[1].currentHp).toBe(8);

    const enemyPierceBase = startPlayerTurn(
      ['shield_wall', 'whistle_blow', 'whistle_blow'],
      ['focus_lens', 'whistle_blow', 'whistle_blow'],
      { playerHp: [12, 12, 12] }
    );
    const enemyPierceTargeted: BattleState = {
      ...enemyPierceBase,
      enemySlots: enemyPierceBase.enemySlots.map((slot, idx) =>
        idx === 0 ? { ...slot, targetIndex: 2 } : slot
      ),
    };
    const intent = getEnemyIntentInfo(enemyPierceTargeted, 0);
    expect(intent?.effectiveTargetIndex).toBe(2);
    expect(intent?.isRedirectedByTaunt).toBe(false);

    const afterEnemy0 = executeSingleEnemyAction(
      beginEnemyTurn(enemyPierceTargeted),
      0
    );
    expect(afterEnemy0.playerSlots[0].currentHp).toBe(12);
    expect(afterEnemy0.playerSlots[2].currentHp).toBe(9);
  });

  it('updates player hasTaunt when equipping or unequipping a Taunt card between rounds', () => {
    const round1 = startPlayerTurn(
      ['shield_wall', 'whistle_blow', 'whistle_blow'],
      ['whistle_blow', 'whistle_blow', 'whistle_blow'],
      { playerHp: [12, 12, 12], enemyHp: [12, 12, 12] }
    );
    expect(round1.playerSlots[0].hasTaunt).toBe(true);

    const round2CardPick = executeEnemyTurn(round1);
    const round2 = pickAndConfirm(round2CardPick, {
      leo: 'whistle_blow',
      maya: 'whistle_blow',
      sam: 'whistle_blow',
    });
    expect(round2.playerSlots[0].hasTaunt).toBe(false);
  });
});

describe('DAMAGE_REDUCTION and EVASION_AURA', () => {
  it('reduces incoming damage by value and clamps at minimum 1 even against 1 ATK', () => {
    const state = startPlayerTurn(
      ['hallway_tackle', 'shield_wall', 'shield_wall'],
      ['calculating_block', 'smoke_bomb', 'mystery_meatloaf'],
      { enemyHp: [15, 15, 15] }
    );

    const hitReduction = executePlayerAction(state, 'leo', 0);
    expect(hitReduction.enemySlots[0].currentHp).toBe(12);

    const hitEvasionMin = executePlayerAction(hitReduction, 'maya', 1);
    expect(hitEvasionMin.enemySlots[1].currentHp).toBe(14);

    const hitReductionMin = executePlayerAction(hitEvasionMin, 'sam', 2);
    expect(hitReductionMin.enemySlots[2].currentHp).toBe(14);
  });

  it('applies reduction after offensive bonuses and before shield absorption, and previews in enemy intent', () => {
    const state = startPlayerTurn(
      ['calculating_block', 'smoke_bomb', 'whistle_blow'],
      ['shield_wall', 'wet_willie', 'whistle_blow'],
      { playerHp: [15, 15, 15], enemyHp: [15, 15, 15] }
    );

    const targeted: BattleState = {
      ...state,
      playerSlots: state.playerSlots.map((slot, idx) =>
        idx === 0 ? { ...slot, shieldTokens: 2 } : slot
      ),
      enemySlots: state.enemySlots.map((slot, idx) =>
        idx === 0
          ? { ...slot, targetIndex: 0 }
          : idx === 1
            ? { ...slot, targetIndex: 1 }
            : slot
      ),
    };

    expect(getEnemyIntentInfo(targeted, 0)?.projectedDamage).toBe(1);
    expect(getEnemyIntentInfo(targeted, 1)?.projectedDamage).toBe(2);

    let turn = beginEnemyTurn(targeted);
    turn = executeSingleEnemyAction(turn, 0);
    expect(turn.playerSlots[0].shieldTokens).toBe(1);
    expect(turn.playerSlots[0].currentHp).toBe(15);

    turn = executeSingleEnemyAction(turn, 1);
    expect(turn.playerSlots[1].currentHp).toBe(13);
  });
});

describe('REVENGE', () => {
  it('deals counter damage back to attacker, respects attacker shieldTokens first, and does not increment attacker hitsTakenThisRound', () => {
    const state = startPlayerTurn(
      ['lunch_tray_guard', 'whistle_blow', 'whistle_blow'],
      ['counter_stance', 'slap_bracelet', 'whistle_blow'],
      { playerHp: [10, 10, 10], enemyHp: [10, 10, 10] }
    );

    const afterNoShield = executePlayerAction(state, 'maya', 0);
    expect(afterNoShield.enemySlots[0].currentHp).toBe(8);
    expect(afterNoShield.playerSlots[1].currentHp).toBe(8);
    expect(afterNoShield.playerSlots[1].hitsTakenThisRound).toBe(0);
    const revengeEvt = (afterNoShield.events ?? []).find(
      (e) => e.type === 'PASSIVE_TRIGGER' && e.actorSide === 'ENEMY'
    );
    expect(revengeEvt?.amount).toBe(2);
    expect(revengeEvt?.shieldAbsorbed).toBe(0);
    expect(revengeEvt?.unblockedAmount).toBe(2);

    const withPartialShield: BattleState = {
      ...state,
      playerSlots: state.playerSlots.map((slot, idx) =>
        idx === 1 ? { ...slot, shieldTokens: 1 } : slot
      ),
    };
    const afterPartial = executePlayerAction(withPartialShield, 'maya', 1);
    expect(afterPartial.playerSlots[1].shieldTokens).toBe(0);
    expect(afterPartial.playerSlots[1].currentHp).toBe(9);
    const partialEvt = (afterPartial.events ?? []).find(
      (e) => e.type === 'PASSIVE_TRIGGER' && e.actorSide === 'ENEMY'
    );
    expect(partialEvt?.shieldAbsorbed).toBe(1);
    expect(partialEvt?.unblockedAmount).toBe(1);

    const shieldedFull = executePlayerAction(state, 'leo', 2);
    const afterFullShield = executePlayerAction(shieldedFull, 'sam', 0);
    expect(afterFullShield.playerSlots[2].shieldTokens).toBe(1);
    expect(afterFullShield.playerSlots[2].currentHp).toBe(10);
  });

  it('can KO attacker immediately and resolves mutual KO of last remaining units to ENEMY winner', () => {
    const state = startPlayerTurn(
      ['hallway_tackle', 'underdog_spirit', 'whistle_blow'],
      ['counter_stance', 'whistle_blow', 'whistle_blow'],
      { playerHp: [2, 10, 10], enemyHp: [4, 10, 10] }
    );

    const afterSelfKo = executePlayerAction(state, 'leo', 0);
    expect(afterSelfKo.enemySlots[0].isKnockedOut).toBe(true);
    expect(afterSelfKo.playerSlots[0].isKnockedOut).toBe(true);
    expect(afterSelfKo.playerSlots[0].currentHp).toBe(0);
    expect(afterSelfKo.playerSlots[1].currentAtk).toBe(4);
    expect(afterSelfKo.winner).toBeNull();

    const lastUnitsState: BattleState = {
      ...state,
      playerSlots: state.playerSlots.map((slot, idx) =>
        idx === 0 ? { ...slot, currentHp: 2 } : { ...slot, currentHp: 0, isKnockedOut: true }
      ),
      enemySlots: state.enemySlots.map((slot, idx) =>
        idx === 0 ? { ...slot, currentHp: 4 } : { ...slot, currentHp: 0, isKnockedOut: true }
      ),
    };
    const mutualKo = executePlayerAction(lastUnitsState, 'leo', 0);
    expect(mutualKo.playerSlots[0].isKnockedOut).toBe(true);
    expect(mutualKo.enemySlots[0].isKnockedOut).toBe(true);
    expect(mutualKo.phase).toBe('RESOLUTION');
    expect(mutualKo.winner).toBe('ENEMY');
  });

  it('triggers player REVENGE during enemy turn for both PLAYER victory and mutual-KO ENEMY victory', () => {
    const base = startPlayerTurn(
      ['counter_stance', 'whistle_blow', 'whistle_blow'],
      ['wet_willie', 'whistle_blow', 'whistle_blow'],
      { playerHp: [10, 10, 10], enemyHp: [2, 10, 10] }
    );

    const winByRevengeState: BattleState = {
      ...base,
      enemySlots: base.enemySlots.map((slot, idx) =>
        idx === 0
          ? { ...slot, currentHp: 2, targetIndex: 0 }
          : { ...slot, currentHp: 0, isKnockedOut: true }
      ),
    };
    const playerWins = executeEnemyTurn(winByRevengeState);
    expect(playerWins.enemySlots[0].isKnockedOut).toBe(true);
    expect(playerWins.playerSlots[0].currentHp).toBe(7);
    expect(playerWins.phase).toBe('RESOLUTION');
    expect(playerWins.winner).toBe('PLAYER');

    const mutualEnemyTurnState: BattleState = {
      ...winByRevengeState,
      playerSlots: winByRevengeState.playerSlots.map((slot, idx) =>
        idx === 0 ? { ...slot, currentHp: 3 } : { ...slot, currentHp: 0, isKnockedOut: true }
      ),
    };
    const enemyWinsMutual = executeEnemyTurn(mutualEnemyTurnState);
    expect(enemyWinsMutual.playerSlots[0].isKnockedOut).toBe(true);
    expect(enemyWinsMutual.enemySlots[0].isKnockedOut).toBe(true);
    expect(enemyWinsMutual.phase).toBe('RESOLUTION');
    expect(enemyWinsMutual.winner).toBe('ENEMY');
  });
});

describe('PUNISH_SLOW', () => {
  it('deals +2 damage only when target.order > attacker.order and not when <= or null', () => {
    const state = startPlayerTurn(
      ['tripwire', 'tripwire', 'tripwire'],
      ['whistle_blow', 'whistle_blow', 'whistle_blow'],
      { enemyHp: [20, 20, 20] }
    );

    const order1VsOrder2 = executePlayerAction(state, 'leo', 1);
    expect(order1VsOrder2.enemySlots[1].currentHp).toBe(15);
    expect(
      (order1VsOrder2.events ?? []).some((e) => e.type === 'PASSIVE_TRIGGER')
    ).toBe(true);

    const order1VsOrder1 = executePlayerAction(state, 'leo', 0);
    expect(order1VsOrder1.enemySlots[0].currentHp).toBe(17);
    expect(
      (order1VsOrder1.events ?? []).some((e) => e.type === 'PASSIVE_TRIGGER')
    ).toBe(false);

    const order2VsOrder1 = executePlayerAction(order1VsOrder2, 'maya', 0);
    expect(order2VsOrder1.enemySlots[0].currentHp).toBe(17);

    const order2VsOrder3 = executePlayerAction(order1VsOrder2, 'maya', 2);
    expect(order2VsOrder3.enemySlots[2].currentHp).toBe(15);

    const nullEnemyOrder: BattleState = {
      ...state,
      enemySlots: state.enemySlots.map((slot, idx) =>
        idx === 2 ? { ...slot, order: null } : slot
      ),
    };
    const vsNullOrder = executePlayerAction(nullEnemyOrder, 'leo', 2);
    expect(vsNullOrder.enemySlots[2].currentHp).toBe(17);
  });

  it('applies enemy PUNISH_SLOW against slower players and previews accurately', () => {
    const state = startPlayerTurn(
      ['whistle_blow', 'whistle_blow', 'whistle_blow'],
      ['tripwire', 'whistle_blow', 'whistle_blow'],
      { playerHp: [20, 20, 20], enemyHp: [20, 20, 20] }
    );

    expect(state.playerSlots[0].order).toBeNull();
    expect(getEnemyIntentInfo(state, 0)?.projectedDamage).toBe(3);

    const afterMaya1 = executePlayerAction(state, 'maya', 1);
    const afterLeo2 = executePlayerAction(afterMaya1, 'leo', 1);
    expect(afterLeo2.playerSlots[0].order).toBe(2);
    expect(afterLeo2.enemySlots[0].order).toBe(1);
    expect(getEnemyIntentInfo(afterLeo2, 0)?.projectedDamage).toBe(5);

    const afterEnemy0 = executeSingleEnemyAction(beginEnemyTurn(afterLeo2), 0);
    expect(afterEnemy0.playerSlots[0].currentHp).toBe(15);
  });
});

describe('UNDERDOG', () => {
  it('scales +value * knockedOutTeammates for both players and enemies and refreshes immediately on mid-round KO', () => {
    const state = startPlayerTurn(
      ['hallway_tackle', 'hallway_tackle', 'underdog_spirit'],
      ['whistle_blow', 'whistle_blow', 'chess_gambit'],
      { playerHp: [2, 2, 15], enemyHp: [4, 4, 20] }
    );

    expect(state.playerSlots[2].currentAtk).toBe(2);
    expect(state.enemySlots[2].currentAtk).toBe(4);
    expect(getEnemyIntentInfo(state, 2)?.projectedDamage).toBe(4);

    const afterKo1 = executePlayerAction(state, 'leo', 0);
    expect(afterKo1.enemySlots[0].isKnockedOut).toBe(true);
    expect(afterKo1.enemySlots[2].currentAtk).toBe(5);
    expect(getEnemyIntentInfo(afterKo1, 2)?.projectedDamage).toBe(5);

    const afterKo2 = executePlayerAction(afterKo1, 'maya', 1);
    expect(afterKo2.enemySlots[1].isKnockedOut).toBe(true);
    expect(afterKo2.enemySlots[2].currentAtk).toBe(6);
    expect(getEnemyIntentInfo(afterKo2, 2)?.projectedDamage).toBe(6);

    const bossState = startPlayerTurn(
      ['hallway_tackle', 'hallway_tackle', 'underdog_spirit'],
      ['whistle_blow', 'whistle_blow', 'principal_expulsion'],
      { playerHp: [2, 2, 20], enemyHp: [4, 4, 25] }
    );
    expect(bossState.enemySlots[2].currentAtk).toBe(5);
    const bossAfter1 = executePlayerAction(bossState, 'leo', 0);
    expect(bossAfter1.enemySlots[2].currentAtk).toBe(7);
    const bossAfter2 = executePlayerAction(bossAfter1, 'maya', 1);
    expect(bossAfter2.enemySlots[2].currentAtk).toBe(9);

    const playerUnderdogState = startPlayerTurn(
      ['whistle_blow', 'whistle_blow', 'underdog_spirit'],
      ['whistle_blow', 'whistle_blow', 'whistle_blow'],
      { playerHp: [2, 2, 20], enemyHp: [20, 20, 20] }
    );
    let enemyTurn = beginEnemyTurn(playerUnderdogState);
    enemyTurn = executeSingleEnemyAction(enemyTurn, 0);
    expect(enemyTurn.playerSlots[0].isKnockedOut).toBe(true);
    expect(enemyTurn.playerSlots[2].currentAtk).toBe(4);

    enemyTurn = executeSingleEnemyAction(enemyTurn, 1);
    expect(enemyTurn.playerSlots[1].isKnockedOut).toBe(true);
    expect(enemyTurn.playerSlots[2].currentAtk).toBe(6);

    const round2 = pickAndConfirm(finishEnemyTurn(enemyTurn), {
      sam: 'underdog_spirit',
    });
    expect(round2.playerSlots[2].currentAtk).toBe(6);
    const samAttack = executePlayerAction(round2, 'sam', 0);
    expect(samAttack.enemySlots[0].currentHp).toBe(14);
  });
});

describe('executePlayerAction error guards', () => {
  it('rejects calls outside PLAYER_TURN or when battle already has a winner', () => {
    const cardPickState = initBattle(
      makeSquad(['whistle_blow', 'whistle_blow', 'whistle_blow']),
      makeEncounter(['whistle_blow', 'whistle_blow', 'whistle_blow'])
    );
    expect(() => executePlayerAction(cardPickState, 'leo', 0)).toThrow(
      'Player actions can only be executed during PLAYER_TURN.'
    );

    const playerTurn = startPlayerTurn(
      ['whistle_blow', 'whistle_blow', 'whistle_blow'],
      ['whistle_blow', 'whistle_blow', 'whistle_blow']
    );
    const enemyTurn = beginEnemyTurn(playerTurn);
    expect(() => executePlayerAction(enemyTurn, 'leo', 0)).toThrow(
      'Player actions can only be executed during PLAYER_TURN.'
    );

    const wonState: BattleState = {
      ...playerTurn,
      winner: 'PLAYER',
      phase: 'RESOLUTION',
    };
    expect(() => executePlayerAction(wonState, 'leo', 0)).toThrow(
      'Player actions can only be executed during PLAYER_TURN.'
    );

    const winnerInPlayerTurn: BattleState = {
      ...playerTurn,
      winner: 'ENEMY',
    };
    expect(() => executePlayerAction(winnerInPlayerTurn, 'leo', 0)).toThrow(
      'Player actions can only be executed during PLAYER_TURN.'
    );
  });

  it('rejects unknown kidId, KO attacker, already acted attacker, and invalid or KO attack/shield targets', () => {
    const state = startPlayerTurn(
      ['whistle_blow', 'lunch_tray_guard', 'whistle_blow'],
      ['whistle_blow', 'whistle_blow', 'whistle_blow'],
      { playerHp: [10, 10, 10], enemyHp: [10, 10, 10] }
    );

    expect(() => executePlayerAction(state, 'unknown_kid', 0)).toThrow(
      "Player kid 'unknown_kid' not found."
    );

    const withKo: BattleState = {
      ...state,
      playerSlots: state.playerSlots.map((slot, idx) =>
        idx === 2 ? { ...slot, currentHp: 0, isKnockedOut: true } : slot
      ),
      enemySlots: state.enemySlots.map((slot, idx) =>
        idx === 2 ? { ...slot, currentHp: 0, isKnockedOut: true } : slot
      ),
    };

    expect(() => executePlayerAction(withKo, 'sam', 0)).toThrow(
      "Player kid 'sam' is knocked out."
    );

    const acted = executePlayerAction(withKo, 'leo', 0);
    expect(() => executePlayerAction(acted, 'leo', 1)).toThrow(
      "Player kid 'leo' has already acted this round."
    );

    expect(() => executePlayerAction(withKo, 'leo', -1)).toThrow(
      "Target index '-1' is invalid or knocked out."
    );
    expect(() => executePlayerAction(withKo, 'leo', 3)).toThrow(
      "Target index '3' is invalid or knocked out."
    );
    expect(() => executePlayerAction(withKo, 'leo', 2)).toThrow(
      "Target index '2' is invalid or knocked out."
    );

    expect(() => executePlayerAction(withKo, 'maya', -1)).toThrow(
      "Shield target index '-1' is invalid or knocked out."
    );
    expect(() => executePlayerAction(withKo, 'maya', 3)).toThrow(
      "Shield target index '3' is invalid or knocked out."
    );
    expect(() => executePlayerAction(withKo, 'maya', 2)).toThrow(
      "Shield target index '2' is invalid or knocked out."
    );
  });
});

describe('generateEnemyPlan and getEnemyIntentInfo', () => {
  it('prefers Taunt for attacks, otherwise prefers highest missing health ratio over raw missing HP', () => {
    const base = startPlayerTurn(
      ['whistle_blow', 'whistle_blow', 'whistle_blow'],
      ['whistle_blow', 'whistle_blow', 'whistle_blow'],
      { playerHp: [20, 10, 10] }
    );

    const ratioState: BattleState = {
      ...base,
      playerSlots: base.playerSlots.map((slot, idx) => {
        if (idx === 0) return { ...slot, currentHp: 15 };
        if (idx === 1) return { ...slot, currentHp: 6 };
        return slot;
      }),
    };
    const plannedRatio = generateEnemyPlan(ratioState);
    expect(plannedRatio.enemySlots[0].targetIndex).toBe(1);
    expect(plannedRatio.enemySlots[1].targetIndex).toBe(1);

    const withTaunt: BattleState = {
      ...ratioState,
      playerSlots: ratioState.playerSlots.map((slot, idx) =>
        idx === 2 ? { ...slot, hasTaunt: true } : slot
      ),
    };
    const plannedTaunt = generateEnemyPlan(withTaunt);
    expect(plannedTaunt.enemySlots[0].targetIndex).toBe(2);
    expect(plannedTaunt.enemySlots[1].targetIndex).toBe(2);

    const noLivingPlayers: BattleState = {
      ...base,
      playerSlots: base.playerSlots.map((slot) => ({
        ...slot,
        currentHp: 0,
        isKnockedOut: true,
      })),
    };
    expect(generateEnemyPlan(noLivingPlayers)).toBe(noLivingPlayers);
  });

  it('scores shield targeting by missing health ratio, taunt bonus, and teammate bonus', () => {
    const allHealthy = startPlayerTurn(
      ['whistle_blow', 'whistle_blow', 'whistle_blow'],
      ['protractor_ward', 'whistle_blow', 'knuckle_crack'],
      { enemyHp: [10, 10, 10] }
    );
    expect(allHealthy.enemySlots[0].targetIndex).toBe(2);

    const heavilyDamagedAlly: BattleState = {
      ...allHealthy,
      enemySlots: allHealthy.enemySlots.map((slot, idx) =>
        idx === 1 ? { ...slot, currentHp: 5 } : slot
      ),
    };
    const plannedDamaged = generateEnemyPlan(heavilyDamagedAlly);
    expect(plannedDamaged.enemySlots[0].targetIndex).toBe(1);

    const noTauntHealthy = startPlayerTurn(
      ['whistle_blow', 'whistle_blow', 'whistle_blow'],
      ['protractor_ward', 'whistle_blow', 'whistle_blow'],
      { enemyHp: [10, 10, 10] }
    );
    expect(noTauntHealthy.enemySlots[0].targetIndex).toBe(1);

    const soleShielder: BattleState = {
      ...noTauntHealthy,
      enemySlots: noTauntHealthy.enemySlots.map((slot, idx) =>
        idx === 0 ? slot : { ...slot, currentHp: 0, isKnockedOut: true }
      ),
    };
    const plannedSelf = generateEnemyPlan(soleShielder);
    expect(plannedSelf.enemySlots[0].targetIndex).toBe(0);
  });

  it('returns null intent for KO or out-of-bounds enemy and handles fallback re-targeting, taunt redirection, shield intents, and buffTargetIndex skipping KO allies', () => {
    const base = startPlayerTurn(
      ['whistle_blow', 'shield_wall', 'whistle_blow'],
      ['rally_shout', 'protractor_ward', 'pass_note'],
      { playerHp: [12, 12, 12], enemyHp: [12, 12, 12] }
    );

    expect(getEnemyIntentInfo(base, -1)).toBeNull();
    expect(getEnemyIntentInfo(base, 3)).toBeNull();

    const custom: BattleState = {
      ...base,
      playerSlots: base.playerSlots.map((slot, idx) =>
        idx === 0
          ? { ...slot, currentHp: 0, isKnockedOut: true }
          : slot
      ),
      enemySlots: base.enemySlots.map((slot, idx) => {
        if (idx === 0) return { ...slot, targetIndex: 0 };
        if (idx === 1) return { ...slot, currentHp: 0, isKnockedOut: true };
        return { ...slot, targetIndex: 2 };
      }),
    };

    expect(getEnemyIntentInfo(custom, 1)).toBeNull();

    const e0Intent = getEnemyIntentInfo(custom, 0);
    expect(e0Intent).toEqual({
      enemyIndex: 0,
      order: 1,
      intentKind: 'ATTACK',
      rawTargetIndex: 0,
      effectiveTargetIndex: 1,
      isRedirectedByTaunt: false,
      projectedDamage: 2,
      projectedShield: 0,
      buffTargetIndex: 2,
      buffAmount: 2,
    });

    const e2Intent = getEnemyIntentInfo(custom, 2);
    expect(e2Intent?.rawTargetIndex).toBe(2);
    expect(e2Intent?.effectiveTargetIndex).toBe(1);
    expect(e2Intent?.isRedirectedByTaunt).toBe(true);
    expect(e2Intent?.buffTargetIndex).toBeNull();
    expect(e2Intent?.buffAmount).toBe(0);

    const shieldFallbackState: BattleState = {
      ...base,
      enemySlots: base.enemySlots.map((slot, idx) => {
        if (idx === 0) return { ...slot, currentHp: 0, isKnockedOut: true };
        if (idx === 1) return { ...slot, targetIndex: 0 };
        return slot;
      }),
    };
    const shieldIntent = getEnemyIntentInfo(shieldFallbackState, 1);
    expect(shieldIntent).toEqual({
      enemyIndex: 1,
      order: 2,
      intentKind: 'SHIELD',
      rawTargetIndex: 0,
      effectiveTargetIndex: 1,
      isRedirectedByTaunt: false,
      projectedDamage: 0,
      projectedShield: 3,
      buffTargetIndex: null,
      buffAmount: 0,
    });
  });
});

describe('Enemy turn resolution, knockouts, winner evaluation, and multi-round battles', () => {
  it('guards beginEnemyTurn, executeSingleEnemyAction, finishEnemyTurn, and executeEnemyTurn across invalid phases and states', () => {
    const cardPick = initBattle(
      makeSquad(['whistle_blow', 'whistle_blow', 'whistle_blow']),
      makeEncounter(['whistle_blow', 'whistle_blow', 'whistle_blow'])
    );
    expect(beginEnemyTurn(cardPick)).toBe(cardPick);
    expect(executeEnemyTurn(cardPick)).toBe(cardPick);
    expect(executeSingleEnemyAction(cardPick, 0)).toBe(cardPick);

    const playerTurn = startPlayerTurn(
      ['lunch_tray_guard', 'whistle_blow', 'whistle_blow'],
      ['whistle_blow', 'protractor_ward', 'whistle_blow'],
      { playerHp: [12, 12, 12], enemyHp: [12, 12, 12] }
    );
    expect(executeSingleEnemyAction(playerTurn, 0)).toBe(playerTurn);

    const withBothShields = executePlayerAction(
      {
        ...playerTurn,
        enemySlots: playerTurn.enemySlots.map((slot, idx) =>
          idx === 0 ? { ...slot, shieldTokens: 4 } : slot
        ),
      },
      'leo',
      0
    );
    expect(withBothShields.roundHistory.length).toBe(1);

    const enemyTurn = beginEnemyTurn(withBothShields);
    expect(enemyTurn.phase).toBe('ENEMY_TURN');
    expect(enemyTurn.roundHistory).toHaveLength(0);
    expect(enemyTurn.enemySlots[0].shieldTokens).toBe(0);
    expect(enemyTurn.playerSlots[0].shieldTokens).toBe(3);

    expect(beginEnemyTurn(enemyTurn)).toBe(enemyTurn);
    expect(executeEnemyTurn(enemyTurn)).toBe(enemyTurn);
    expect(executeSingleEnemyAction(enemyTurn, -1)).toBe(enemyTurn);
    expect(executeSingleEnemyAction(enemyTurn, 3)).toBe(enemyTurn);

    const afterE0 = executeSingleEnemyAction(enemyTurn, 0);
    expect(afterE0.enemySlots[0].hasActed).toBe(true);
    expect(executeSingleEnemyAction(afterE0, 0)).toBe(afterE0);

    const withKoEnemy: BattleState = {
      ...afterE0,
      enemySlots: afterE0.enemySlots.map((slot, idx) =>
        idx === 2 ? { ...slot, currentHp: 0, isKnockedOut: true } : slot
      ),
    };
    expect(executeSingleEnemyAction(withKoEnemy, 2)).toBe(withKoEnemy);

    const afterShieldEnemy = executeSingleEnemyAction(withKoEnemy, 1);
    const totalEnemyShields = afterShieldEnemy.enemySlots.reduce(
      (sum, slot) => sum + slot.shieldTokens,
      0
    );
    expect(totalEnemyShields).toBe(3);

    const nextRound = finishEnemyTurn(afterShieldEnemy);
    expect(nextRound.round).toBe(2);
    expect(nextRound.phase).toBe('CARD_PICK');
    expect(nextRound.playerSlots[0].shieldTokens).toBe(0);
    expect(
      nextRound.enemySlots.reduce((sum, slot) => sum + slot.shieldTokens, 0)
    ).toBe(3);

    const decidedState: BattleState = {
      ...enemyTurn,
      winner: 'PLAYER',
      phase: 'RESOLUTION',
    };
    expect(beginEnemyTurn(decidedState)).toBe(decidedState);
    expect(executeSingleEnemyAction(decidedState, 0)).toBe(decidedState);
    expect(finishEnemyTurn(decidedState)).toBe(decidedState);
    expect(executeEnemyTurn(decidedState)).toBe(decidedState);
  });

  it('re-targets attack and shield enemy actions when original target is KO mid-turn and tracks hitsTakenThisRound', () => {
    const base = startPlayerTurn(
      ['lunch_tray_guard', 'whistle_blow', 'whistle_blow'],
      ['whistle_blow', 'whistle_blow', 'protractor_ward'],
      { playerHp: [2, 10, 10], enemyHp: [10, 10, 10] }
    );

    const shieldedState = executePlayerAction(base, 'leo', 1);
    const prepared: BattleState = {
      ...shieldedState,
      enemySlots: shieldedState.enemySlots.map((slot, idx) => {
        if (idx === 0) return { ...slot, targetIndex: 0 };
        if (idx === 1) return { ...slot, targetIndex: 0 };
        return { ...slot, targetIndex: 0 };
      }),
    };

    let turn = beginEnemyTurn(prepared);
    turn = executeSingleEnemyAction(turn, 0);
    expect(turn.playerSlots[0].isKnockedOut).toBe(true);
    expect(turn.playerSlots[0].hitsTakenThisRound).toBe(1);

    turn = executeSingleEnemyAction(turn, 1);
    expect(turn.playerSlots[1].shieldTokens).toBe(1);
    expect(turn.playerSlots[1].currentHp).toBe(10);
    expect(turn.playerSlots[1].hitsTakenThisRound).toBe(1);

    const withEnemy0Ko: BattleState = {
      ...turn,
      enemySlots: turn.enemySlots.map((slot, idx) =>
        idx === 0 ? { ...slot, currentHp: 0, isKnockedOut: true } : slot
      ),
    };
    const afterE2Shield = executeSingleEnemyAction(withEnemy0Ko, 2);
    expect(afterE2Shield.enemySlots[1].shieldTokens).toBe(3);

    const round2 = finishEnemyTurn(afterE2Shield);
    expect(round2.playerSlots[0].hitsTakenThisRound).toBe(0);
    expect(round2.playerSlots[1].hitsTakenThisRound).toBe(0);
    expect(round2.playerSlots[0].drawnCardIds).toHaveLength(0);
    expect(round2.playerSlots[1].drawnCardIds).toHaveLength(2);
  });

  it('stops executeEnemyTurn immediately on defeat before remaining enemies act', () => {
    const state = startPlayerTurn(
      ['whistle_blow', 'whistle_blow', 'whistle_blow'],
      ['hallway_tackle', 'whistle_blow', 'whistle_blow'],
      { playerHp: [4, 1, 1], enemyHp: [10, 10, 10] }
    );

    const oneLeft: BattleState = {
      ...state,
      playerSlots: state.playerSlots.map((slot, idx) =>
        idx === 0 ? slot : { ...slot, currentHp: 0, isKnockedOut: true }
      ),
    };

    const afterTurn = executeEnemyTurn(oneLeft);
    expect(afterTurn.phase).toBe('RESOLUTION');
    expect(afterTurn.winner).toBe('ENEMY');
    expect(afterTurn.round).toBe(1);
    expect(afterTurn.enemySlots[0].hasActed).toBe(true);
    expect(afterTurn.enemySlots[1].hasActed).toBe(false);
    expect(afterTurn.enemySlots[2].hasActed).toBe(false);
  });

  it('handles applyImmediateKnockouts idempotency and evaluateBattleWinner outcomes directly', () => {
    const base = startPlayerTurn(
      ['whistle_blow', 'whistle_blow', 'whistle_blow'],
      ['whistle_blow', 'whistle_blow', 'whistle_blow']
    );

    expect(evaluateBattleWinner(base)).toBe(base);

    const negativeHp: BattleState = {
      ...base,
      enemySlots: base.enemySlots.map((slot, idx) =>
        idx === 0 ? { ...slot, currentHp: -5, order: 1, targetIndex: 0 } : slot
      ),
    };
    const afterKo = applyImmediateKnockouts(negativeHp);
    expect(afterKo.enemySlots[0].isKnockedOut).toBe(true);
    expect(afterKo.enemySlots[0].currentHp).toBe(0);
    expect(afterKo.enemySlots[0].order).toBeNull();
    expect(afterKo.enemySlots[0].targetIndex).toBeNull();
    const koCountFirst = (afterKo.events ?? []).filter(
      (e) => e.type === 'KNOCKOUT'
    ).length;
    expect(koCountFirst).toBe(1);

    const afterKoAgain = applyImmediateKnockouts(afterKo);
    const koCountSecond = (afterKoAgain.events ?? []).filter(
      (e) => e.type === 'KNOCKOUT'
    ).length;
    expect(koCountSecond).toBe(1);

    const allDead: BattleState = {
      ...base,
      playerSlots: base.playerSlots.map((s) => ({
        ...s,
        currentHp: 0,
        isKnockedOut: true,
      })),
      enemySlots: base.enemySlots.map((s) => ({
        ...s,
        currentHp: 0,
        isKnockedOut: true,
      })),
    };
    const mutual = evaluateBattleWinner(allDead);
    expect(mutual.phase).toBe('RESOLUTION');
    expect(mutual.winner).toBe('ENEMY');

    const allEnemiesDead: BattleState = {
      ...base,
      enemySlots: base.enemySlots.map((s) => ({
        ...s,
        currentHp: 0,
        isKnockedOut: true,
      })),
    };
    const victory = evaluateBattleWinner(allEnemiesDead);
    expect(victory.phase).toBe('RESOLUTION');
    expect(victory.winner).toBe('PLAYER');
  });

  it('plays a complete multi-round battle from initBattle to Victory', () => {
    const squad = makeSquad(
      ['strike_vanguard', 'hallway_tackle', 'prank_caller'],
      [15, 15, 15]
    );
    const encounter = makeEncounter(
      ['whistle_blow', 'whistle_blow', 'whistle_blow'],
      [8, 8, 8]
    );

    let battle = initBattle(squad, encounter);
    expect(battle.round).toBe(1);
    expect(battle.phase).toBe('CARD_PICK');

    battle = pickAndConfirm(battle, {
      leo: 'strike_vanguard',
      maya: 'hallway_tackle',
      sam: 'prank_caller',
    });
    battle = executePlayerAction(battle, 'leo', 0);
    battle = executePlayerAction(battle, 'maya', 0);
    battle = executePlayerAction(battle, 'sam', 1);
    expect(battle.enemySlots[0].isKnockedOut).toBe(true);
    expect(battle.enemySlots[1].currentHp).toBe(4);
    expect(battle.winner).toBeNull();

    battle = executeEnemyTurn(battle);
    expect(battle.round).toBe(2);
    expect(battle.phase).toBe('CARD_PICK');

    battle = pickAndConfirm(battle, {
      leo: 'wet_willie',
      maya: 'wet_willie',
      sam: 'wet_willie',
    });
    battle = executePlayerAction(battle, 'leo', 1);
    battle = executePlayerAction(battle, 'maya', 1);
    battle = executePlayerAction(battle, 'sam', 2);
    expect(battle.enemySlots[1].isKnockedOut).toBe(true);
    expect(battle.enemySlots[2].currentHp).toBe(5);
    expect(battle.winner).toBeNull();

    battle = executeEnemyTurn(battle);
    expect(battle.round).toBe(3);

    battle = pickAndConfirm(battle, {
      leo: 'detention_slip',
      maya: 'detention_slip',
      sam: 'detention_slip',
    });
    battle = executePlayerAction(battle, 'leo', 2);
    battle = executePlayerAction(battle, 'maya', 2);
    battle = executePlayerAction(battle, 'sam', 2);

    expect(battle.phase).toBe('RESOLUTION');
    expect(battle.winner).toBe('PLAYER');
    expect(battle.enemySlots.every((e) => e.isKnockedOut)).toBe(true);
    expect(battle.playerSlots.some((p) => !p.isKnockedOut)).toBe(true);
  });

  it('plays a complete multi-round battle from initBattle to Defeat', () => {
    const squad = makeSquad(
      ['shield_wall', 'whistle_blow', 'whistle_blow'],
      [6, 6, 6]
    );
    const encounter = makeEncounter(
      ['principal_expulsion', 'locker_slam', 'hallway_tackle'],
      [30, 30, 30]
    );

    let battle = initBattle(squad, encounter);
    let safetyRounds = 0;

    while (battle.winner === null && safetyRounds < 10) {
      safetyRounds += 1;
      battle = pickAndConfirm(battle);
      const firstLivingEnemy = battle.enemySlots.findIndex((e) => !e.isKnockedOut);
      for (const slot of battle.playerSlots) {
        if (!slot.isKnockedOut && battle.winner === null) {
          battle = executePlayerAction(battle, slot.kidId, firstLivingEnemy);
        }
      }
      if (battle.winner === null) {
        battle = executeEnemyTurn(battle);
      }
    }

    expect(safetyRounds).toBeGreaterThan(1);
    expect(battle.phase).toBe('RESOLUTION');
    expect(battle.winner).toBe('ENEMY');
    expect(battle.playerSlots.every((p) => p.isKnockedOut)).toBe(true);
    expect(battle.enemySlots.some((e) => !e.isKnockedOut)).toBe(true);
  });
});
