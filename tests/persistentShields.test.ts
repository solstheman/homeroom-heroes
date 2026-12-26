import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, it, expect } from 'vitest';
import {
  applyImmediateKnockouts,
  beginEnemyTurn,
  confirmRoundCardSelections,
  executeEnemyTurn,
  executePlayerAction,
  executeSingleEnemyAction,
  finishEnemyTurn,
  initBattle,
  selectRoundCard,
  startRound,
  undoLastPlayerAction,
} from '../src/engine/battleEngine';
import {
  createInitialRun,
  deserializeRun,
  retryCurrentEncounter,
  serializeRun,
  startCurrentEncounter,
} from '../src/engine/runManager';
import { ENCOUNTER_CATALOG, getCardById } from '../src/data/catalogs';
import type {
  BattleState,
  EncounterDefinition,
  SquadMember,
} from '../src/models/types';
import { CardPickScreen } from '../src/components/CardPickScreen';
import { CardDetailsCard } from '../src/components/CardDetailsModal';
import { CardInspectorModal } from '../src/components/CardInspectorModal';

function makeSquad(
  cards: [string, string, string],
  hp: [number, number, number] = [12, 12, 12]
): SquadMember[] {
  const ids = ['leo', 'maya', 'sam'] as const;
  const names = ['Leo', 'Maya', 'Sam'] as const;
  return ids.map((kidId, idx) => ({
    kidId,
    name: names[idx],
    baseDef: hp[idx],
    deck: Array.from(
      new Set([
        cards[idx],
        'lunch_tray_guard',
        'hoodie_padding',
        'whistle_blow',
        'quick_jab',
        'binder_bash',
      ])
    ),
    activeCardId: cards[idx],
  }));
}

function makeEncounter(
  enemyCards: [string, string, string],
  hp: [number, number, number] = [12, 12, 12]
): EncounterDefinition {
  return {
    id: 'test_persistent_shields',
    stage: 1,
    name: 'Shield Test Squad',
    subtitle: 'Persistence Tests',
    enemies: enemyCards.map((cardId, idx) => ({
      kidId: `enemy_${idx}`,
      name: `Rival ${idx + 1}`,
      baseDef: hp[idx],
      cardId,
    })),
  };
}

function pickAndConfirm(
  state: BattleState,
  cards: [string, string, string]
): BattleState {
  let next: BattleState = {
    ...state,
    playerSlots: state.playerSlots.map((slot, idx) => {
      if (slot.isKnockedOut) return slot;
      const desired = cards[idx];
      const drawn = slot.drawnCardIds.includes(desired)
        ? slot.drawnCardIds
        : [desired, slot.drawnCardIds[1] ?? 'whistle_blow'];
      const drawPile = slot.drawPile.includes(desired)
        ? slot.drawPile
        : [desired, ...slot.drawPile];
      return {
        ...slot,
        drawnCardIds: drawn,
        drawPile,
      };
    }),
  };

  for (let i = 0; i < next.playerSlots.length; i++) {
    const slot = next.playerSlots[i];
    if (!slot.isKnockedOut) {
      next = selectRoundCard(next, slot.kidId, cards[i]);
    }
  }
  return confirmRoundCardSelections(next);
}

describe('Persistent shields across rounds', () => {
  it('persists enemy shields across multiple rounds until absorbed by player attacks', () => {
    const encounter = makeEncounter(
      ['whistle_blow', 'protractor_ward', 'whistle_blow'],
      [15, 15, 15]
    );
    let battle = initBattle(
      makeSquad(['quick_jab', 'whistle_blow', 'whistle_blow']),
      encounter
    );

    battle = pickAndConfirm(battle, ['quick_jab', 'whistle_blow', 'whistle_blow']);
    battle = executeEnemyTurn(battle);
    expect(battle.round).toBe(2);
    expect(battle.phase).toBe('CARD_PICK');
    const shieldedIdx = battle.enemySlots.findIndex((e) => e.shieldTokens > 0);
    expect(shieldedIdx).not.toBe(-1);
    expect(battle.enemySlots[shieldedIdx].shieldTokens).toBe(3);

    battle = pickAndConfirm(battle, ['quick_jab', 'whistle_blow', 'whistle_blow']);
    expect(battle.phase).toBe('PLAYER_TURN');
    expect(battle.enemySlots[shieldedIdx].shieldTokens).toBe(3);

    battle = beginEnemyTurn(battle);
    expect(battle.enemySlots[shieldedIdx].shieldTokens).toBe(3);

    battle = executeSingleEnemyAction(battle, 1);
    expect(battle.enemySlots[shieldedIdx].shieldTokens).toBe(6);

    battle = finishEnemyTurn(battle);
    expect(battle.round).toBe(3);
    expect(battle.enemySlots[shieldedIdx].shieldTokens).toBe(6);

    battle = pickAndConfirm(battle, ['quick_jab', 'whistle_blow', 'whistle_blow']);
    expect(battle.enemySlots[shieldedIdx].shieldTokens).toBe(6);

    battle = executePlayerAction(battle, 'leo', shieldedIdx);
    expect(battle.enemySlots[shieldedIdx].shieldTokens).toBe(3);
    expect(battle.enemySlots[shieldedIdx].currentHp).toBe(15);

    battle = executePlayerAction(battle, 'maya', shieldedIdx);
    expect(battle.enemySlots[shieldedIdx].shieldTokens).toBe(1);
    expect(battle.enemySlots[shieldedIdx].currentHp).toBe(15);

    battle = executePlayerAction(battle, 'sam', shieldedIdx);
    expect(battle.enemySlots[shieldedIdx].shieldTokens).toBe(0);
    expect(battle.enemySlots[shieldedIdx].currentHp).toBe(14);
  });

  it('persists unused and partially consumed player shields across rounds and stacks with new shields', () => {
    const encounter = makeEncounter(
      ['whistle_blow', 'protractor_ward', 'protractor_ward'],
      [15, 15, 15]
    );
    let battle = initBattle(
      makeSquad(['lunch_tray_guard', 'hoodie_padding', 'whistle_blow']),
      encounter
    );

    battle = pickAndConfirm(battle, [
      'lunch_tray_guard',
      'hoodie_padding',
      'whistle_blow',
    ]);
    battle = executePlayerAction(battle, 'leo', 0);
    battle = executePlayerAction(battle, 'maya', 2);
    expect(battle.playerSlots[0].shieldTokens).toBe(3);
    expect(battle.playerSlots[2].shieldTokens).toBe(3);

    battle = executeEnemyTurn(battle);
    expect(battle.round).toBe(2);
    expect(battle.phase).toBe('CARD_PICK');
    expect(battle.playerSlots[0].shieldTokens).toBe(1);
    expect(battle.playerSlots[0].currentHp).toBe(12);
    expect(battle.playerSlots[2].shieldTokens).toBe(3);
    expect(battle.playerSlots[2].currentHp).toBe(12);

    battle = pickAndConfirm(battle, [
      'lunch_tray_guard',
      'whistle_blow',
      'whistle_blow',
    ]);
    expect(battle.playerSlots[0].shieldTokens).toBe(1);
    expect(battle.playerSlots[2].shieldTokens).toBe(3);

    battle = executePlayerAction(battle, 'leo', 0);
    expect(battle.playerSlots[0].shieldTokens).toBe(4);
    expect(battle.combatLog[battle.combatLog.length - 1]).toContain('[4 shield]');
    expect(battle.combatLog[battle.combatLog.length - 1]).not.toContain(
      'round shield'
    );
  });

  it('restores prior persistent shield count on undo instead of zeroing it', () => {
    const encounter = makeEncounter(
      ['protractor_ward', 'protractor_ward', 'protractor_ward'],
      [15, 15, 15]
    );
    let battle = initBattle(
      makeSquad(['lunch_tray_guard', 'whistle_blow', 'whistle_blow']),
      encounter
    );

    battle = pickAndConfirm(battle, [
      'lunch_tray_guard',
      'whistle_blow',
      'whistle_blow',
    ]);
    battle = executePlayerAction(battle, 'leo', 1);
    battle = executeEnemyTurn(battle);
    battle = pickAndConfirm(battle, [
      'lunch_tray_guard',
      'whistle_blow',
      'whistle_blow',
    ]);

    expect(battle.playerSlots[1].shieldTokens).toBe(3);

    const stacked = executePlayerAction(battle, 'leo', 1);
    expect(stacked.playerSlots[1].shieldTokens).toBe(6);

    const undone = undoLastPlayerAction(stacked);
    expect(undone.playerSlots[1].shieldTokens).toBe(3);
    expect(undone.playerSlots[0].hasActed).toBe(false);
  });

  it('uses persistent player shield from previous round to absorb REVENGE counter damage', () => {
    const encounter = makeEncounter(
      ['counter_stance', 'protractor_ward', 'protractor_ward'],
      [15, 15, 15]
    );
    let battle = initBattle(
      makeSquad(['lunch_tray_guard', 'whistle_blow', 'whistle_blow']),
      encounter
    );

    battle = pickAndConfirm(battle, [
      'lunch_tray_guard',
      'whistle_blow',
      'whistle_blow',
    ]);
    battle = executePlayerAction(battle, 'leo', 1);
    battle = executeEnemyTurn(battle);

    battle = pickAndConfirm(battle, [
      'whistle_blow',
      'whistle_blow',
      'whistle_blow',
    ]);
    expect(battle.playerSlots[1].shieldTokens).toBe(3);

    battle = executePlayerAction(battle, 'maya', 0);
    expect(battle.playerSlots[1].shieldTokens).toBe(1);
    expect(battle.playerSlots[1].currentHp).toBe(12);
  });

  it('clears shields on knocked out units across applyImmediateKnockouts, startRound, and beginEnemyTurn', () => {
    const encounter = makeEncounter(
      ['whistle_blow', 'whistle_blow', 'whistle_blow'],
      [10, 10, 10]
    );
    let battle = initBattle(
      makeSquad(['whistle_blow', 'whistle_blow', 'whistle_blow']),
      encounter
    );
    battle = pickAndConfirm(battle, [
      'whistle_blow',
      'whistle_blow',
      'whistle_blow',
    ]);

    const lethalWithResidualShield: BattleState = {
      ...battle,
      playerSlots: battle.playerSlots.map((slot, idx) =>
        idx === 0 ? { ...slot, currentHp: 0, shieldTokens: 5 } : { ...slot, shieldTokens: 2 }
      ),
      enemySlots: battle.enemySlots.map((slot, idx) =>
        idx === 0 ? { ...slot, currentHp: 0, shieldTokens: 4 } : { ...slot, shieldTokens: 3 }
      ),
    };

    const afterKo = applyImmediateKnockouts(lethalWithResidualShield);
    expect(afterKo.playerSlots[0].isKnockedOut).toBe(true);
    expect(afterKo.playerSlots[0].shieldTokens).toBe(0);
    expect(afterKo.playerSlots[1].shieldTokens).toBe(2);
    expect(afterKo.enemySlots[0].isKnockedOut).toBe(true);
    expect(afterKo.enemySlots[0].shieldTokens).toBe(0);
    expect(afterKo.enemySlots[1].shieldTokens).toBe(3);

    const enemyTurn = beginEnemyTurn({
      ...afterKo,
      enemySlots: afterKo.enemySlots.map((slot, idx) =>
        idx === 0 ? { ...slot, shieldTokens: 7 } : slot
      ),
    });
    expect(enemyTurn.enemySlots[0].shieldTokens).toBe(0);
    expect(enemyTurn.enemySlots[1].shieldTokens).toBe(3);

    const nextRound = startRound(
      {
        ...enemyTurn,
        playerSlots: enemyTurn.playerSlots.map((slot, idx) =>
          idx === 0 ? { ...slot, shieldTokens: 9 } : slot
        ),
      },
      2
    );
    expect(nextRound.playerSlots[0].shieldTokens).toBe(0);
    expect(nextRound.playerSlots[1].shieldTokens).toBe(2);
    expect(nextRound.enemySlots[0].shieldTokens).toBe(0);
    expect(nextRound.enemySlots[1].shieldTokens).toBe(3);
  });

  it('starts new battles and encounter retries with zero shields and preserves shields through serialization', () => {
    const run = startCurrentEncounter(createInitialRun());
    let battle = pickAndConfirm(run.activeBattle!, [
      'lunch_tray_guard',
      'whistle_blow',
      'whistle_blow',
    ]);
    battle = executePlayerAction(battle, 'leo', 1);
    battle = executeEnemyTurn(battle);

    expect(battle.phase).toBe('CARD_PICK');
    expect(battle.playerSlots[1].shieldTokens).toBe(3);

    const saved = serializeRun({ ...run, activeBattle: battle });
    const restored = deserializeRun(saved);
    expect(restored.activeBattle!.phase).toBe('CARD_PICK');
    expect(restored.activeBattle!.playerSlots[1].shieldTokens).toBe(3);

    const retried = retryCurrentEncounter({ ...run, activeBattle: battle });
    expect(retried.activeBattle!.playerSlots.every((s) => s.shieldTokens === 0)).toBe(true);
    expect(retried.activeBattle!.enemySlots.every((s) => s.shieldTokens === 0)).toBe(true);
  });

  it('renders persistent shield pill on CardPickScreen and updated shield copy in modals', () => {
    const encounter = ENCOUNTER_CATALOG[0];
    let battle = initBattle(
      makeSquad(['lunch_tray_guard', 'whistle_blow', 'whistle_blow']),
      encounter
    );
    battle = {
      ...battle,
      playerSlots: battle.playerSlots.map((slot, idx) => {
        if (idx === 0) return { ...slot, shieldTokens: 4 };
        if (idx === 2) return { ...slot, currentHp: 0, isKnockedOut: true, shieldTokens: 0 };
        return slot;
      }),
    };

    const pickMarkup = renderToStaticMarkup(
      React.createElement(CardPickScreen, {
        battle,
        encounter,
        onSelectCard: () => {},
        onUndoKid: () => {},
        onStartRound: () => {},
        onOpenSettings: () => {},
      })
    );
    expect(pickMarkup).toContain('pick-row-shield-pill');
    expect(pickMarkup).toContain('🔰 4');

    const shieldCard = getCardById('lunch_tray_guard');
    const detailsMarkup = renderToStaticMarkup(
      React.createElement(CardDetailsCard, { card: shieldCard })
    );
    expect(detailsMarkup).toContain('persists across rounds');
    expect(detailsMarkup).not.toContain('for the round');

    const inspectorMarkup = renderToStaticMarkup(
      React.createElement(CardInspectorModal, {
        slot: battle.playerSlots[0],
        battle,
        onClose: () => {},
      })
    );
    expect(inspectorMarkup).toContain('Shield Grant');
    expect(inspectorMarkup).not.toContain('Round Shield Grant');
    expect(inspectorMarkup).toContain('persists across rounds');
  });
});
