import { describe, it, expect } from 'vitest';
import {
  beginEnemyTurn,
  confirmRoundCardSelections,
  executePlayerAction,
  getEnemyTargetBonusPreview,
  getPlayerNextActionPreview,
  initBattle,
  selectRoundCard,
  undoLastPlayerAction,
} from '../src/engine/battleEngine';
import { createInitialRun, startCurrentEncounter } from '../src/engine/runManager';
import { ENCOUNTER_CATALOG } from '../src/data/catalogs';
import type { BattleState } from '../src/models/types';

function enterPlayerTurnWithCards(
  overrides: Record<string, string> = {}
): BattleState {
  let battle = startCurrentEncounter(createInitialRun()).activeBattle!;
  battle = {
    ...battle,
    playerSlots: battle.playerSlots.map((slot) => {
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

  for (const slot of battle.playerSlots) {
    if (!slot.isKnockedOut) {
      battle = selectRoundCard(
        battle,
        slot.kidId,
        overrides[slot.kidId] ?? slot.drawnCardIds[0]
      );
    }
  }

  return confirmRoundCardSelections(battle);
}

describe('Order & Synergy Bonus Preview — Engine Logic', () => {
  it('previews ORDER_BONUS for 1st and 2nd actions as playerActionsTaken advances', () => {
    let battle = enterPlayerTurnWithCards({
      leo: 'strike_vanguard',
      maya: 'shield_wall',
      sam: 'distraction_glare',
    });

    const leoFirst = getPlayerNextActionPreview(battle, 'leo')!;
    expect(leoFirst.nextOrder).toBe(1);
    expect(leoFirst.orderBonus).toBe(2);
    expect(leoFirst.projectedAtk).toBe(5);
    expect(leoFirst.badges).toEqual([
      {
        kind: 'ORDER_BONUS',
        label: '1ST +2',
        bonusValue: 2,
        isTargetConditional: false,
      },
    ]);

    const samBeforeFirst = getPlayerNextActionPreview(battle, 'sam')!;
    expect(samBeforeFirst.orderBonus).toBe(0);
    expect(samBeforeFirst.projectedAtk).toBe(2);
    expect(samBeforeFirst.badges).toEqual([]);

    battle = executePlayerAction(battle, 'maya', 1);

    const leoSecond = getPlayerNextActionPreview(battle, 'leo')!;
    expect(leoSecond.nextOrder).toBe(2);
    expect(leoSecond.orderBonus).toBe(0);
    expect(leoSecond.projectedAtk).toBe(3);
    expect(leoSecond.badges).toEqual([]);

    const samSecond = getPlayerNextActionPreview(battle, 'sam')!;
    expect(samSecond.nextOrder).toBe(2);
    expect(samSecond.orderBonus).toBe(2);
    expect(samSecond.projectedAtk).toBe(4);
    expect(samSecond.badges).toEqual([
      {
        kind: 'ORDER_BONUS',
        label: '2ND +2',
        bonusValue: 2,
        isTargetConditional: false,
      },
    ]);

    battle = executePlayerAction(battle, 'leo', 0);

    const samThird = getPlayerNextActionPreview(battle, 'sam')!;
    expect(samThird.nextOrder).toBe(3);
    expect(samThird.orderBonus).toBe(0);
    expect(samThird.projectedAtk).toBe(2);
    expect(samThird.badges).toEqual([]);
  });

  it('previews pending Rally buff combined with ORDER_BONUS and matches executed ATK exactly', () => {
    let battle = enterPlayerTurnWithCards({
      leo: 'rally_shout',
      maya: 'shield_wall',
      sam: 'distraction_glare',
    });

    battle = executePlayerAction(battle, 'leo', 0);

    const mayaPreview = getPlayerNextActionPreview(battle, 'maya')!;
    expect(mayaPreview.rallyBonus).toBe(2);
    expect(mayaPreview.projectedAtk).toBe(3);
    expect(mayaPreview.badges.map((b) => b.label)).toEqual(['RALLY +2']);

    const samPreview = getPlayerNextActionPreview(battle, 'sam')!;
    expect(samPreview.nextOrder).toBe(2);
    expect(samPreview.orderBonus).toBe(2);
    expect(samPreview.rallyBonus).toBe(2);
    expect(samPreview.totalBonus).toBe(4);
    expect(samPreview.projectedAtk).toBe(6);
    expect(samPreview.badges.map((b) => b.label)).toEqual(['2ND +2', 'RALLY +2']);

    const afterSam = executePlayerAction(battle, 'sam', 1);
    const samSlot = afterSam.playerSlots.find((s) => s.kidId === 'sam')!;
    expect(samSlot.currentAtk).toBe(samPreview.projectedAtk);

    const mayaAfterConsumed = getPlayerNextActionPreview(afterSam, 'maya')!;
    expect(mayaAfterConsumed.rallyBonus).toBe(0);
    expect(mayaAfterConsumed.projectedAtk).toBe(1);
    expect(mayaAfterConsumed.badges).toEqual([]);
  });

  it('previews PRISTINE_BONUS only while at full health', () => {
    const fullBattle = enterPlayerTurnWithCards({
      leo: 'quick_jab',
      maya: 'binder_bash',
      sam: 'smoke_bomb',
    });

    const fullPreview = getPlayerNextActionPreview(fullBattle, 'maya')!;
    expect(fullPreview.pristineBonus).toBe(2);
    expect(fullPreview.projectedAtk).toBe(3);
    expect(fullPreview.badges).toEqual([
      {
        kind: 'PRISTINE_BONUS',
        label: 'FULL HP +2',
        bonusValue: 2,
        isTargetConditional: false,
      },
    ]);

    const damagedBattle: BattleState = {
      ...fullBattle,
      playerSlots: fullBattle.playerSlots.map((s) =>
        s.kidId === 'maya' ? { ...s, currentHp: s.baseDef - 1 } : s
      ),
    };
    const damagedPreview = getPlayerNextActionPreview(damagedBattle, 'maya')!;
    expect(damagedPreview.pristineBonus).toBe(0);
    expect(damagedPreview.badges).toEqual([]);
  });

  it('previews EXECUTE_BONUS only when at least one living enemy is below full health', () => {
    let battle = enterPlayerTurnWithCards({
      leo: 'hallway_tackle',
      maya: 'shield_wall',
      sam: 'smoke_bomb',
    });

    const initialPreview = getPlayerNextActionPreview(battle, 'leo')!;
    expect(initialPreview.executeBonus).toBe(0);
    expect(initialPreview.badges).toEqual([]);

    battle = executePlayerAction(battle, 'maya', 1);
    const afterChipPreview = getPlayerNextActionPreview(battle, 'leo')!;
    expect(afterChipPreview.executeBonus).toBe(2);
    expect(afterChipPreview.badges).toEqual([
      {
        kind: 'EXECUTE_BONUS',
        label: 'EXEC +2',
        bonusValue: 2,
        isTargetConditional: true,
      },
    ]);

    const damagedEnemyKoBattle: BattleState = {
      ...battle,
      enemySlots: battle.enemySlots.map((e, idx) =>
        idx === 1 ? { ...e, currentHp: 0, isKnockedOut: true } : e
      ),
    };
    const afterOnlyDamagedKo = getPlayerNextActionPreview(
      damagedEnemyKoBattle,
      'leo'
    )!;
    expect(afterOnlyDamagedKo.executeBonus).toBe(0);
    expect(afterOnlyDamagedKo.badges).toEqual([]);
  });

  it('previews PUNISH_SLOW only when a living enemy has order greater than nextOrder', () => {
    let battle = enterPlayerTurnWithCards({
      leo: 'quick_jab',
      maya: 'shield_wall',
      sam: 'tripwire',
    });

    const firstActionPreview = getPlayerNextActionPreview(battle, 'sam')!;
    expect(firstActionPreview.punishSlowBonus).toBe(2);
    expect(firstActionPreview.badges).toEqual([
      {
        kind: 'PUNISH_SLOW',
        label: 'FAST +2',
        bonusValue: 2,
        isTargetConditional: true,
      },
    ]);

    battle = executePlayerAction(battle, 'leo', 0);
    battle = executePlayerAction(battle, 'maya', 1);

    const thirdActionPreview = getPlayerNextActionPreview(battle, 'sam')!;
    expect(thirdActionPreview.nextOrder).toBe(3);
    expect(thirdActionPreview.punishSlowBonus).toBe(0);
    expect(thirdActionPreview.badges).toEqual([]);
  });

  it('returns null outside PLAYER_TURN, when winner exists, for unknown/KO/acted kids, and for shield cards', () => {
    const cardPickBattle = startCurrentEncounter(createInitialRun()).activeBattle!;
    expect(getPlayerNextActionPreview(cardPickBattle, 'leo')).toBeNull();

    let battle = enterPlayerTurnWithCards({
      leo: 'rally_shout',
      maya: 'lunch_tray_guard',
      sam: 'smoke_bomb',
    });

    expect(getPlayerNextActionPreview(battle, 'unknown_kid')).toBeNull();
    expect(getPlayerNextActionPreview(battle, 'maya')).toBeNull();

    battle = executePlayerAction(battle, 'leo', 0);
    expect(getPlayerNextActionPreview(battle, 'leo')).toBeNull();
    expect(getPlayerNextActionPreview(battle, 'maya')).toBeNull();

    const koSamBattle: BattleState = {
      ...battle,
      playerSlots: battle.playerSlots.map((s) =>
        s.kidId === 'sam' ? { ...s, currentHp: 0, isKnockedOut: true } : s
      ),
    };
    expect(getPlayerNextActionPreview(koSamBattle, 'sam')).toBeNull();

    const enemyTurnBattle = beginEnemyTurn(battle);
    expect(getPlayerNextActionPreview(enemyTurnBattle, 'sam')).toBeNull();

    const wonBattle: BattleState = {
      ...battle,
      phase: 'RESOLUTION',
      winner: 'PLAYER',
    };
    expect(getPlayerNextActionPreview(wonBattle, 'sam')).toBeNull();
  });

  it('computes exact projectedAtk when a hero has a negative roundAtkModifier clamped at 1', () => {
    const battle = enterPlayerTurnWithCards({
      leo: 'quick_jab',
      maya: 'shield_wall',
      sam: 'smoke_bomb',
    });

    const debuffedWithRally: BattleState = {
      ...battle,
      pendingPlayerAtkBuff: 2,
      playerSlots: battle.playerSlots.map((s) =>
        s.kidId === 'leo' ? { ...s, roundAtkModifier: -2, currentAtk: 1 } : s
      ),
    };

    const preview = getPlayerNextActionPreview(debuffedWithRally, 'leo')!;
    expect(preview.projectedAtk).toBe(2);

    const executed = executePlayerAction(debuffedWithRally, 'leo', 0);
    expect(executed.playerSlots[0].currentAtk).toBe(preview.projectedAtk);
  });

  it('restores previous bonus previews accurately when an action is undone', () => {
    let battle = enterPlayerTurnWithCards({
      leo: 'rally_shout',
      maya: 'strike_vanguard',
      sam: 'distraction_glare',
    });

    expect(getPlayerNextActionPreview(battle, 'maya')!.badges.map((b) => b.label)).toEqual([
      '1ST +2',
    ]);
    expect(getPlayerNextActionPreview(battle, 'sam')!.badges).toEqual([]);

    battle = executePlayerAction(battle, 'leo', 0);
    expect(getPlayerNextActionPreview(battle, 'sam')!.badges.map((b) => b.label)).toEqual([
      '2ND +2',
      'RALLY +2',
    ]);

    battle = undoLastPlayerAction(battle);
    expect(getPlayerNextActionPreview(battle, 'maya')!.badges.map((b) => b.label)).toEqual([
      '1ST +2',
    ]);
    expect(getPlayerNextActionPreview(battle, 'sam')!.badges).toEqual([]);
  });
});

describe('Enemy Target Bonus Markers', () => {
  it('marks only slower enemies as bonus targets for PUNISH_SLOW across action orders', () => {
    let battle = enterPlayerTurnWithCards({
      leo: 'quick_jab',
      maya: 'shield_wall',
      sam: 'tripwire',
    });

    expect(getEnemyTargetBonusPreview(battle, 'sam', 0)).toBeNull();
    const enemy1First = getEnemyTargetBonusPreview(battle, 'sam', 1)!;
    const enemy2First = getEnemyTargetBonusPreview(battle, 'sam', 2)!;
    expect(enemy1First.bonusDamage).toBe(2);
    expect(enemy1First.projectedDamage).toBe(5);
    expect(enemy1First.badges.map((b) => b.label)).toEqual(['FAST +2']);
    expect(enemy2First.bonusDamage).toBe(2);
    expect(enemy2First.badges.map((b) => b.label)).toEqual(['FAST +2']);

    battle = executePlayerAction(battle, 'leo', 0);

    expect(getEnemyTargetBonusPreview(battle, 'sam', 0)).toBeNull();
    expect(getEnemyTargetBonusPreview(battle, 'sam', 1)).toBeNull();
    const enemy2Second = getEnemyTargetBonusPreview(battle, 'sam', 2)!;
    expect(enemy2Second.bonusDamage).toBe(2);
    expect(enemy2Second.badges.map((b) => b.label)).toEqual(['FAST +2']);

    battle = executePlayerAction(battle, 'maya', 1);

    expect(getEnemyTargetBonusPreview(battle, 'sam', 0)).toBeNull();
    expect(getEnemyTargetBonusPreview(battle, 'sam', 1)).toBeNull();
    expect(getEnemyTargetBonusPreview(battle, 'sam', 2)).toBeNull();
  });

  it('marks only damaged living enemies as bonus targets for EXECUTE_BONUS', () => {
    let battle = enterPlayerTurnWithCards({
      leo: 'hallway_tackle',
      maya: 'shield_wall',
      sam: 'smoke_bomb',
    });

    expect(getEnemyTargetBonusPreview(battle, 'leo', 0)).toBeNull();
    expect(getEnemyTargetBonusPreview(battle, 'leo', 1)).toBeNull();
    expect(getEnemyTargetBonusPreview(battle, 'leo', 2)).toBeNull();

    battle = executePlayerAction(battle, 'maya', 1);

    expect(getEnemyTargetBonusPreview(battle, 'leo', 0)).toBeNull();
    const damagedEnemyPreview = getEnemyTargetBonusPreview(battle, 'leo', 1)!;
    expect(damagedEnemyPreview.bonusDamage).toBe(2);
    expect(damagedEnemyPreview.projectedDamage).toBe(6);
    expect(damagedEnemyPreview.badges.map((b) => b.label)).toEqual(['EXEC +2']);
    expect(getEnemyTargetBonusPreview(battle, 'leo', 2)).toBeNull();

    const koDamagedBattle: BattleState = {
      ...battle,
      enemySlots: battle.enemySlots.map((e, idx) =>
        idx === 1 ? { ...e, currentHp: 0, isKnockedOut: true } : e
      ),
    };
    expect(getEnemyTargetBonusPreview(koDamagedBattle, 'leo', 1)).toBeNull();
  });

  it('returns null for unconditional bonuses, shield cards, invalid indices, and non-PLAYER_TURN phases', () => {
    const battle = enterPlayerTurnWithCards({
      leo: 'strike_vanguard',
      maya: 'lunch_tray_guard',
      sam: 'binder_bash',
    });

    expect(getEnemyTargetBonusPreview(battle, 'leo', 0)).toBeNull();
    expect(getEnemyTargetBonusPreview(battle, 'leo', 1)).toBeNull();
    expect(getEnemyTargetBonusPreview(battle, 'maya', 0)).toBeNull();
    expect(getEnemyTargetBonusPreview(battle, 'sam', 0)).toBeNull();
    expect(getEnemyTargetBonusPreview(battle, 'sam', 99)).toBeNull();
    expect(getEnemyTargetBonusPreview(battle, 'unknown', 0)).toBeNull();

    const enemyTurnBattle = beginEnemyTurn(battle);
    expect(getEnemyTargetBonusPreview(enemyTurnBattle, 'leo', 0)).toBeNull();

    const wonBattle: BattleState = {
      ...battle,
      phase: 'RESOLUTION',
      winner: 'PLAYER',
    };
    expect(getEnemyTargetBonusPreview(wonBattle, 'leo', 0)).toBeNull();
  });

  it('respects enemy Taunt when determining reachable bonus targets', () => {
    const run = createInitialRun();
    let stage3Battle = initBattle(run.squad, ENCOUNTER_CATALOG[2]);
    stage3Battle = {
      ...stage3Battle,
      playerSlots: stage3Battle.playerSlots.map((slot) => {
        const overrideId =
          slot.kidId === 'leo'
            ? 'hallway_tackle'
            : slot.kidId === 'maya'
              ? 'shield_wall'
              : 'tripwire';
        return {
          ...slot,
          drawnCardIds: [overrideId, slot.drawnCardIds[1] ?? slot.deck[1]],
        };
      }),
    };
    stage3Battle = selectRoundCard(stage3Battle, 'leo', 'hallway_tackle');
    stage3Battle = selectRoundCard(stage3Battle, 'maya', 'shield_wall');
    stage3Battle = selectRoundCard(stage3Battle, 'sam', 'tripwire');
    stage3Battle = confirmRoundCardSelections(stage3Battle);

    const damagedNonTaunterBattle: BattleState = {
      ...stage3Battle,
      enemySlots: stage3Battle.enemySlots.map((e, idx) =>
        idx === 1 ? { ...e, currentHp: e.baseDef - 2 } : e
      ),
    };

    expect(getEnemyTargetBonusPreview(damagedNonTaunterBattle, 'leo', 0)).toBeNull();
    expect(getEnemyTargetBonusPreview(damagedNonTaunterBattle, 'leo', 1)).toBeNull();
    expect(getPlayerNextActionPreview(damagedNonTaunterBattle, 'leo')!.executeBonus).toBe(0);

    expect(getEnemyTargetBonusPreview(damagedNonTaunterBattle, 'sam', 0)).toBeNull();
    expect(getEnemyTargetBonusPreview(damagedNonTaunterBattle, 'sam', 1)).toBeNull();
    expect(getEnemyTargetBonusPreview(damagedNonTaunterBattle, 'sam', 2)).toBeNull();
    expect(getPlayerNextActionPreview(damagedNonTaunterBattle, 'sam')!.punishSlowBonus).toBe(0);

    const damagedTaunterBattle: BattleState = {
      ...damagedNonTaunterBattle,
      enemySlots: damagedNonTaunterBattle.enemySlots.map((e, idx) =>
        idx === 0 ? { ...e, currentHp: e.baseDef - 3 } : e
      ),
    };
    expect(getEnemyTargetBonusPreview(damagedTaunterBattle, 'leo', 0)!.bonusDamage).toBe(2);
    expect(getEnemyTargetBonusPreview(damagedTaunterBattle, 'leo', 1)).toBeNull();

    const koTaunterBattle: BattleState = {
      ...damagedNonTaunterBattle,
      enemySlots: damagedNonTaunterBattle.enemySlots.map((e, idx) =>
        idx === 0 ? { ...e, currentHp: 0, isKnockedOut: true } : e
      ),
    };
    expect(getEnemyTargetBonusPreview(koTaunterBattle, 'leo', 1)!.bonusDamage).toBe(2);
    expect(getEnemyTargetBonusPreview(koTaunterBattle, 'sam', 1)!.bonusDamage).toBe(2);
    expect(getEnemyTargetBonusPreview(koTaunterBattle, 'sam', 2)!.bonusDamage).toBe(2);
  });
});
