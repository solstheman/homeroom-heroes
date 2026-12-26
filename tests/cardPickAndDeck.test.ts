import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, it, expect } from 'vitest';
import {
  DEFAULT_ROUND_CARD_CHOICES,
  initBattle,
  startRound,
  selectRoundCard,
  undoRoundCardSelection,
  confirmRoundCardSelections,
} from '../src/engine/battleEngine';
import {
  ENCOUNTER_CATALOG,
  HERO_CATALOG,
  getCardById,
} from '../src/data/catalogs';
import type {
  BattleSlot,
  BattleState,
  CombatPhase,
  SquadMember,
} from '../src/models/types';
import { CardPickScreen } from '../src/components/CardPickScreen';

function buildSquad(
  overrides: Partial<Record<string, Partial<SquadMember>>> = {}
): SquadMember[] {
  return HERO_CATALOG.map((hero) => ({
    kidId: hero.id,
    name: hero.name,
    baseDef: hero.baseDef,
    deck: [...hero.deck],
    activeCardId: hero.defaultCardId,
    ...overrides[hero.id],
  }));
}

function createFreshBattle(
  squadOverrides: Partial<Record<string, Partial<SquadMember>>> = {},
  encounterIndex = 0
): BattleState {
  return initBattle(
    buildSquad(squadOverrides),
    ENCOUNTER_CATALOG[encounterIndex]
  );
}

function updatePlayerSlot(
  state: BattleState,
  kidId: string,
  updater: (slot: BattleSlot) => BattleSlot
): BattleState {
  return {
    ...state,
    playerSlots: state.playerSlots.map((slot) =>
      slot.kidId === kidId ? updater(slot) : slot
    ),
  };
}

function selectForAllLiving(state: BattleState, choiceIndex = 0): BattleState {
  let next = state;
  for (const slot of next.playerSlots) {
    if (!slot.isKnockedOut) {
      next = selectRoundCard(next, slot.kidId, slot.drawnCardIds[choiceIndex]);
    }
  }
  return next;
}

describe('Card Selection — initBattle & startRound', () => {
  it('initializes battle in CARD_PICK drawing 2 distinct cards per living kid without aliasing input decks', () => {
    const squad = buildSquad();
    const originalLeoDeck = [...squad[0].deck];
    const battle = initBattle(squad, ENCOUNTER_CATALOG[0]);

    squad[0].deck.push('extra_mutated_card');

    expect(battle.round).toBe(1);
    expect(battle.phase).toBe('CARD_PICK');
    expect(battle.winner).toBeNull();
    expect(battle.playerActionsTaken).toBe(0);
    expect(battle.pendingPlayerAtkBuff).toBe(0);
    expect(battle.pendingEnemyAtkBuff).toBe(0);
    expect(battle.roundHistory).toEqual([]);
    expect(battle.events).toEqual([
      {
        type: 'PHASE_CHANGE',
        description: 'Round 1 Card Selection begins.',
      },
    ]);

    expect(battle.playerSlots[0].deck).toEqual(originalLeoDeck);

    for (const slot of battle.playerSlots) {
      expect(slot.deck).toHaveLength(6);
      expect(slot.drawPile).toEqual(slot.deck);
      expect(slot.discardPile).toEqual([]);
      expect(slot.drawnCardIds).toHaveLength(DEFAULT_ROUND_CARD_CHOICES);
      expect(new Set(slot.drawnCardIds).size).toBe(DEFAULT_ROUND_CARD_CHOICES);
      for (const drawnId of slot.drawnCardIds) {
        expect(slot.deck).toContain(drawnId);
      }
      expect(slot.pickedCardId).toBeNull();
      expect(slot.shieldTokens).toBe(0);
      expect(slot.hasActed).toBe(false);
      expect(slot.order).toBeNull();
      expect(slot.targetIndex).toBeNull();
    }

    for (const enemy of battle.enemySlots) {
      expect(enemy.drawnCardIds).toEqual([]);
      expect(enemy.pickedCardId).toBeNull();
      expect(enemy.order).toBeNull();
      expect(enemy.targetIndex).toBeNull();
    }
  });

  it('uses custom SquadMember.baseDef when provided and falls back to hero catalog baseDef when omitted', () => {
    const squad = buildSquad({
      leo: { baseDef: 14 },
      maya: { baseDef: undefined },
    });
    const battle = initBattle(squad, ENCOUNTER_CATALOG[0]);

    expect(battle.playerSlots[0].baseDef).toBe(14);
    expect(battle.playerSlots[0].currentHp).toBe(14);
    expect(battle.playerSlots[1].baseDef).toBe(HERO_CATALOG[1].baseDef);
    expect(battle.playerSlots[1].currentHp).toBe(HERO_CATALOG[1].baseDef);
  });

  it('resets per-round flags, modifiers, and history on startRound while preserving living shields on both sides', () => {
    const base = createFreshBattle();
    const dirtyState: BattleState = {
      ...base,
      phase: 'ENEMY_TURN',
      playerActionsTaken: 3,
      pendingPlayerAtkBuff: 2,
      pendingEnemyAtkBuff: 3,
      roundHistory: [
        {
          round: 1,
          phase: 'PLAYER_TURN',
          playerSlots: base.playerSlots,
          enemySlots: base.enemySlots,
          combatLog: [],
          winner: null,
          events: [],
          playerActionsTaken: 0,
          pendingPlayerAtkBuff: 0,
          pendingEnemyAtkBuff: 0,
        },
      ],
      playerSlots: base.playerSlots.map((slot) => ({
        ...slot,
        order: 1,
        targetIndex: 0,
        hasActed: true,
        roundAtkModifier: -2,
        hitsTakenThisRound: 2,
        shieldTokens: 4,
        pickedCardId: slot.drawnCardIds[0],
      })),
      enemySlots: base.enemySlots.map((slot, idx) => ({
        ...slot,
        order: (idx + 1) as 1 | 2 | 3,
        targetIndex: 0,
        hasActed: true,
        roundAtkModifier: 2,
        hitsTakenThisRound: 1,
        shieldTokens: 3,
        isKnockedOut: idx === 2,
      })),
    };

    const next = startRound(dirtyState, 2);

    expect(next.round).toBe(2);
    expect(next.phase).toBe('CARD_PICK');
    expect(next.playerActionsTaken).toBe(0);
    expect(next.pendingPlayerAtkBuff).toBe(0);
    expect(next.pendingEnemyAtkBuff).toBe(0);
    expect(next.roundHistory).toEqual([]);
    expect(next.events?.[next.events.length - 1]).toEqual({
      type: 'PHASE_CHANGE',
      description: 'Round 2 Card Selection begins.',
    });

    for (const slot of next.playerSlots) {
      expect(slot.order).toBeNull();
      expect(slot.targetIndex).toBeNull();
      expect(slot.hasActed).toBe(false);
      expect(slot.roundAtkModifier).toBe(0);
      expect(slot.hitsTakenThisRound).toBe(0);
      expect(slot.shieldTokens).toBe(4);
      expect(slot.pickedCardId).toBeNull();
      expect(slot.drawnCardIds).toHaveLength(2);
    }

    expect(next.enemySlots[0].shieldTokens).toBe(3);
    expect(next.enemySlots[1].shieldTokens).toBe(3);
    expect(next.enemySlots[2].shieldTokens).toBe(0);
    for (const enemy of next.enemySlots) {
      expect(enemy.order).toBeNull();
      expect(enemy.targetIndex).toBeNull();
      expect(enemy.hasActed).toBe(false);
      expect(enemy.roundAtkModifier).toBe(0);
      expect(enemy.hitsTakenThisRound).toBe(0);
      expect(enemy.drawnCardIds).toEqual([]);
      expect(enemy.pickedCardId).toBeNull();
    }
  });

  it('gives KO kids empty drawnCardIds, null pickedCardId, zero shieldTokens, and hasActed false in startRound', () => {
    const base = createFreshBattle();
    const koDrawPile = ['shield_wall', 'binder_bash'];
    const koDiscardPile = [
      'calculating_block',
      'counter_stance',
      'focus_lens',
      'lunch_tray_guard',
    ];
    const withKoMaya = updatePlayerSlot(base, 'maya', (slot) => ({
      ...slot,
      isKnockedOut: true,
      currentHp: 0,
      order: 2,
      targetIndex: 1,
      hasActed: true,
      roundAtkModifier: 3,
      hitsTakenThisRound: 4,
      shieldTokens: 5,
      drawnCardIds: ['shield_wall', 'binder_bash'],
      pickedCardId: 'shield_wall',
      drawPile: [...koDrawPile],
      discardPile: [...koDiscardPile],
    }));

    const next = startRound(withKoMaya, 2);
    const maya = next.playerSlots.find((s) => s.kidId === 'maya')!;
    const leo = next.playerSlots.find((s) => s.kidId === 'leo')!;
    const sam = next.playerSlots.find((s) => s.kidId === 'sam')!;

    expect(maya.isKnockedOut).toBe(true);
    expect(maya.drawnCardIds).toEqual([]);
    expect(maya.pickedCardId).toBeNull();
    expect(maya.shieldTokens).toBe(0);
    expect(maya.hasActed).toBe(false);
    expect(maya.order).toBeNull();
    expect(maya.targetIndex).toBeNull();
    expect(maya.roundAtkModifier).toBe(0);
    expect(maya.hitsTakenThisRound).toBe(0);
    expect(maya.drawPile).toEqual(koDrawPile);
    expect(maya.discardPile).toEqual(koDiscardPile);

    expect(leo.drawnCardIds).toHaveLength(2);
    expect(sam.drawnCardIds).toHaveLength(2);
  });
});

describe('Card Selection — Deck & Discard Cycling', () => {
  it('cycles a full 6-card deck without repeating discarded cards until drawPile.length < choiceCount, then reshuffles while keeping remaining draw cards', () => {
    let battle = createFreshBattle();
    const leoDeck = [...battle.playerSlots[0].deck];
    const pickedHistory: string[] = [];

    for (let round = 1; round <= 5; round++) {
      const leo = battle.playerSlots[0];
      expect(leo.drawPile).toHaveLength(7 - round);
      expect(leo.discardPile).toHaveLength(round - 1);
      expect(leo.drawnCardIds).toHaveLength(2);
      expect(new Set(leo.drawnCardIds).size).toBe(2);

      for (const cardId of leo.drawnCardIds) {
        expect(leo.drawPile).toContain(cardId);
        expect(leo.discardPile).not.toContain(cardId);
      }

      const chosen = leo.drawnCardIds[0];
      const unchosen = leo.drawnCardIds[1];
      pickedHistory.push(chosen);

      battle = selectForAllLiving(battle, 0);
      battle = confirmRoundCardSelections(battle);

      const leoAfterConfirm = battle.playerSlots[0];
      expect(leoAfterConfirm.drawPile).toHaveLength(6 - round);
      expect(leoAfterConfirm.discardPile).toEqual(pickedHistory);
      expect(leoAfterConfirm.drawPile).not.toContain(chosen);
      expect(leoAfterConfirm.drawPile).toContain(unchosen);
      expect(leoAfterConfirm.discardPile).not.toContain(unchosen);

      if (round < 5) {
        battle = startRound(battle, round + 1);
      }
    }

    const lastRemainingCard = battle.playerSlots[0].drawPile[0];
    const fiveDiscardedCards = [...battle.playerSlots[0].discardPile];
    expect(battle.playerSlots[0].drawPile).toHaveLength(1);
    expect(fiveDiscardedCards).toHaveLength(5);

    battle = startRound(battle, 6);
    const leoRound6 = battle.playerSlots[0];

    expect(leoRound6.drawnCardIds).toHaveLength(2);
    expect(new Set(leoRound6.drawnCardIds).size).toBe(2);
    expect(leoRound6.drawnCardIds[0]).toBe(lastRemainingCard);
    expect(fiveDiscardedCards).toContain(leoRound6.drawnCardIds[1]);
    expect(leoRound6.discardPile).toEqual([]);
    expect(leoRound6.drawPile).toHaveLength(6);
    expect([...leoRound6.drawPile].sort()).toEqual([...leoDeck].sort());

    battle = selectForAllLiving(battle, 0);
    battle = confirmRoundCardSelections(battle);

    expect(battle.playerSlots[0].drawPile).toHaveLength(5);
    expect(battle.playerSlots[0].discardPile).toEqual([lastRemainingCard]);
  });

  it('reshuffles discardPile when drawPile is completely empty', () => {
    const base = createFreshBattle();
    const leoDeck = [...base.playerSlots[0].deck];
    const emptyDrawState = updatePlayerSlot(base, 'leo', (slot) => ({
      ...slot,
      drawPile: [],
      discardPile: [...leoDeck],
    }));

    const next = startRound(emptyDrawState, 2);
    const leo = next.playerSlots[0];

    expect(leo.drawnCardIds).toHaveLength(2);
    expect(new Set(leo.drawnCardIds).size).toBe(2);
    expect(leo.discardPile).toEqual([]);
    expect(leo.drawPile).toHaveLength(6);
    expect([...leo.drawPile].sort()).toEqual([...leoDeck].sort());
  });

  it('supports custom choiceCount = 1 and cycles all 6 cards before reshuffling on round 7', () => {
    let battle = startRound(createFreshBattle(), 1, 1);
    const seen = new Set<string>();

    for (let round = 1; round <= 6; round++) {
      const leo = battle.playerSlots[0];
      expect(leo.drawnCardIds).toHaveLength(1);
      expect(leo.drawPile).toHaveLength(7 - round);
      expect(leo.discardPile).toHaveLength(round - 1);
      expect(seen.has(leo.drawnCardIds[0])).toBe(false);
      seen.add(leo.drawnCardIds[0]);

      battle = selectForAllLiving(battle, 0);
      battle = confirmRoundCardSelections(battle);

      if (round < 6) {
        battle = startRound(battle, round + 1, 1);
      }
    }

    expect(seen.size).toBe(6);
    expect(battle.playerSlots[0].drawPile).toEqual([]);
    expect(battle.playerSlots[0].discardPile).toHaveLength(6);

    battle = startRound(battle, 7, 1);
    const leoRound7 = battle.playerSlots[0];
    expect(leoRound7.drawnCardIds).toHaveLength(1);
    expect(leoRound7.drawPile).toHaveLength(6);
    expect(leoRound7.discardPile).toEqual([]);
  });

  it('supports custom choiceCount = 3 and keeps both remaining draw cards when reshuffling at 2 < 3', () => {
    let battle = startRound(createFreshBattle(), 1, 3);
    const leoDeck = [...battle.playerSlots[0].deck];

    for (let round = 1; round <= 4; round++) {
      const leo = battle.playerSlots[0];
      expect(leo.drawnCardIds).toHaveLength(3);
      expect(new Set(leo.drawnCardIds).size).toBe(3);
      for (const cardId of leo.drawnCardIds) {
        expect(leo.discardPile).not.toContain(cardId);
      }

      battle = selectForAllLiving(battle, 0);
      battle = confirmRoundCardSelections(battle);

      if (round < 4) {
        battle = startRound(battle, round + 1, 3);
      }
    }

    const remainingBeforeReshuffle = [...battle.playerSlots[0].drawPile];
    const discardBeforeReshuffle = [...battle.playerSlots[0].discardPile];
    expect(remainingBeforeReshuffle).toHaveLength(2);
    expect(discardBeforeReshuffle).toHaveLength(4);

    battle = startRound(battle, 5, 3);
    const leoRound5 = battle.playerSlots[0];

    expect(leoRound5.drawnCardIds).toHaveLength(3);
    expect(new Set(leoRound5.drawnCardIds).size).toBe(3);
    for (const remainingCard of remainingBeforeReshuffle) {
      expect(leoRound5.drawnCardIds).toContain(remainingCard);
    }
    const pulledFromDiscard = leoRound5.drawnCardIds.filter((id) =>
      discardBeforeReshuffle.includes(id)
    );
    expect(pulledFromDiscard).toHaveLength(1);
    expect(leoRound5.discardPile).toEqual([]);
    expect([...leoRound5.drawPile].sort()).toEqual([...leoDeck].sort());
  });

  it('caps drawnCardIds at total deck size when choiceCount exceeds deck size', () => {
    const base = createFreshBattle();
    const leoDeck = [...base.playerSlots[0].deck];
    const splitState = updatePlayerSlot(base, 'leo', (slot) => ({
      ...slot,
      drawPile: leoDeck.slice(0, 2),
      discardPile: leoDeck.slice(2),
    }));

    const next = startRound(splitState, 2, 10);
    const leo = next.playerSlots[0];

    expect(leo.drawnCardIds).toHaveLength(6);
    expect(new Set(leo.drawnCardIds).size).toBe(6);
    expect([...leo.drawnCardIds].sort()).toEqual([...leoDeck].sort());
    expect(new Set(leo.drawnCardIds.slice(0, 2))).toEqual(
      new Set(leoDeck.slice(0, 2))
    );
    expect(leo.discardPile).toEqual([]);
    expect(leo.drawPile).toHaveLength(6);
  });

  it('handles choiceCount = 0 by drawing zero cards without reshuffling piles', () => {
    const base = createFreshBattle();
    const splitState = updatePlayerSlot(base, 'leo', (slot) => ({
      ...slot,
      drawPile: [slot.deck[0]],
      discardPile: slot.deck.slice(1),
    }));

    const next = startRound(splitState, 2, 0);
    const leo = next.playerSlots[0];

    expect(leo.drawnCardIds).toEqual([]);
    expect(leo.drawPile).toEqual([leo.deck[0]]);
    expect(leo.discardPile).toEqual(leo.deck.slice(1));
  });
});

describe('Card Selection — selectRoundCard', () => {
  it('picks a drawn card, swaps directly to the other drawn card, and toggles off when clicked again', () => {
    const initial = createFreshBattle();
    const [firstChoice, secondChoice] = initial.playerSlots[0].drawnCardIds;

    const pickedFirst = selectRoundCard(initial, 'leo', firstChoice);
    expect(initial.playerSlots[0].pickedCardId).toBeNull();
    expect(pickedFirst.playerSlots[0].pickedCardId).toBe(firstChoice);
    expect(pickedFirst.playerSlots[1].pickedCardId).toBeNull();
    expect(pickedFirst.playerSlots[2].pickedCardId).toBeNull();

    const swapped = selectRoundCard(pickedFirst, 'leo', secondChoice);
    expect(swapped.playerSlots[0].pickedCardId).toBe(secondChoice);

    const toggledOff = selectRoundCard(swapped, 'leo', secondChoice);
    expect(toggledOff.playerSlots[0].pickedCardId).toBeNull();
  });

  it('throws when selecting a card that was not drawn for that kid', () => {
    const battle = createFreshBattle();
    const leo = battle.playerSlots[0];
    const undrawnDeckCard = leo.deck.find(
      (id) => !leo.drawnCardIds.includes(id)
    )!;

    expect(() => selectRoundCard(battle, 'leo', undrawnDeckCard)).toThrow(
      `Card '${undrawnDeckCard}' was not drawn for 'leo'.`
    );
    expect(() => selectRoundCard(battle, 'leo', 'nonexistent_card')).toThrow(
      "Card 'nonexistent_card' was not drawn for 'leo'."
    );
  });

  it('is a no-op for a KO kid even if the card was not drawn', () => {
    const base = createFreshBattle();
    const withKo = updatePlayerSlot(base, 'maya', (slot) => ({
      ...slot,
      isKnockedOut: true,
      currentHp: 0,
      drawnCardIds: [],
      pickedCardId: null,
    }));

    const result = selectRoundCard(withKo, 'maya', 'shield_wall');
    expect(result.playerSlots[1].pickedCardId).toBeNull();
    expect(result.playerSlots[1].isKnockedOut).toBe(true);
  });

  it('is a no-op for an unknown kidId', () => {
    const base = createFreshBattle();
    const result = selectRoundCard(base, 'unknown_kid', 'strike_vanguard');

    expect(result.playerSlots).toEqual(base.playerSlots);
  });

  it.each<CombatPhase>(['PLAYER_TURN', 'ENEMY_TURN', 'RESOLUTION'])(
    'is a no-op when phase is %s',
    (phase) => {
      const base = createFreshBattle();
      const wrongPhase: BattleState = { ...base, phase };
      const result = selectRoundCard(
        wrongPhase,
        'leo',
        wrongPhase.playerSlots[0].drawnCardIds[0]
      );

      expect(result).toBe(wrongPhase);
    }
  );

  it.each<'PLAYER' | 'ENEMY'>(['PLAYER', 'ENEMY'])(
    'is a no-op when winner is %s even during CARD_PICK',
    (winner) => {
      const base = createFreshBattle();
      const finished: BattleState = { ...base, phase: 'CARD_PICK', winner };
      const result = selectRoundCard(
        finished,
        'leo',
        finished.playerSlots[0].drawnCardIds[0]
      );

      expect(result).toBe(finished);
    }
  );
});

describe('Card Selection — undoRoundCardSelection', () => {
  it('unselects a picked card while keeping other kids selections intact', () => {
    let battle = createFreshBattle();
    battle = selectForAllLiving(battle, 0);

    const mayaPick = battle.playerSlots[1].pickedCardId;
    const samPick = battle.playerSlots[2].pickedCardId;

    const undone = undoRoundCardSelection(battle, 'leo');

    expect(undone.playerSlots[0].pickedCardId).toBeNull();
    expect(undone.playerSlots[1].pickedCardId).toBe(mayaPick);
    expect(undone.playerSlots[2].pickedCardId).toBe(samPick);
    expect(battle.playerSlots[0].pickedCardId).not.toBeNull();
  });

  it('is a no-op for an unpicked kid or an unknown kid', () => {
    const fresh = createFreshBattle();
    const withMayaPicked = selectRoundCard(
      fresh,
      'maya',
      fresh.playerSlots[1].drawnCardIds[0]
    );

    const afterUnpicked = undoRoundCardSelection(withMayaPicked, 'leo');
    expect(afterUnpicked.playerSlots[0].pickedCardId).toBeNull();
    expect(afterUnpicked.playerSlots[1].pickedCardId).toBe(
      withMayaPicked.playerSlots[1].pickedCardId
    );

    const afterUnknown = undoRoundCardSelection(withMayaPicked, 'ghost_kid');
    expect(afterUnknown.playerSlots).toEqual(withMayaPicked.playerSlots);
  });

  it.each<CombatPhase>(['PLAYER_TURN', 'ENEMY_TURN', 'RESOLUTION'])(
    'is a no-op when phase is %s',
    (phase) => {
      const base = selectForAllLiving(createFreshBattle(), 0);
      const wrongPhase: BattleState = { ...base, phase };
      const result = undoRoundCardSelection(wrongPhase, 'leo');

      expect(result).toBe(wrongPhase);
    }
  );

  it.each<'PLAYER' | 'ENEMY'>(['PLAYER', 'ENEMY'])(
    'is a no-op when winner is %s even during CARD_PICK',
    (winner) => {
      const base = selectForAllLiving(createFreshBattle(), 0);
      const finished: BattleState = { ...base, phase: 'CARD_PICK', winner };
      const result = undoRoundCardSelection(finished, 'leo');

      expect(result).toBe(finished);
    }
  );
});

describe('Card Selection — confirmRoundCardSelections', () => {
  it('throws when any living kid has not picked a card', () => {
    const base = createFreshBattle();
    expect(() => confirmRoundCardSelections(base)).toThrow(
      'All living kids must choose a card before starting the round.'
    );

    const twoPicked = selectRoundCard(
      selectRoundCard(base, 'leo', base.playerSlots[0].drawnCardIds[0]),
      'maya',
      base.playerSlots[1].drawnCardIds[0]
    );
    expect(() => confirmRoundCardSelections(twoPicked)).toThrow(
      'All living kids must choose a card before starting the round.'
    );
  });

  it('succeeds when KO kids have pickedCardId null and all living kids have picked', () => {
    const base = createFreshBattle();
    const withKoSam = updatePlayerSlot(base, 'sam', (slot) => ({
      ...slot,
      isKnockedOut: true,
      currentHp: 0,
      drawnCardIds: [],
      pickedCardId: null,
    }));

    const picked = selectForAllLiving(withKoSam, 0);
    const confirmed = confirmRoundCardSelections(picked);

    expect(confirmed.phase).toBe('PLAYER_TURN');
    expect(confirmed.playerSlots[2].isKnockedOut).toBe(true);
    expect(confirmed.playerSlots[2].pickedCardId).toBeNull();
    expect(confirmed.playerSlots[2].drawnCardIds).toEqual([]);
    expect(confirmed.playerSlots[0].drawnCardIds).toEqual([]);
    expect(confirmed.playerSlots[1].drawnCardIds).toEqual([]);
  });

  it('moves picked cards from drawPile to discardPile, clears drawn/picked fields, updates stats, preserves shieldTokens, and generates top-down enemy plan', () => {
    let state = createFreshBattle();
    state = updatePlayerSlot(state, 'leo', (slot) => ({
      ...slot,
      drawnCardIds: ['hallway_tackle', 'quick_jab'],
      shieldTokens: 4,
    }));
    state = updatePlayerSlot(state, 'maya', (slot) => ({
      ...slot,
      drawnCardIds: ['lunch_tray_guard', 'binder_bash'],
      shieldTokens: 2,
    }));
    state = updatePlayerSlot(state, 'sam', (slot) => ({
      ...slot,
      drawnCardIds: ['underdog_spirit', 'tripwire'],
      shieldTokens: 3,
    }));

    state = selectRoundCard(state, 'leo', 'hallway_tackle');
    state = selectRoundCard(state, 'maya', 'lunch_tray_guard');
    state = selectRoundCard(state, 'sam', 'underdog_spirit');

    const confirmed = confirmRoundCardSelections(state);

    expect(confirmed.phase).toBe('PLAYER_TURN');
    expect(confirmed.events?.[confirmed.events.length - 1]).toEqual({
      type: 'PHASE_CHANGE',
      description: 'Round 1 Player Turn begins.',
    });

    const leo = confirmed.playerSlots[0];
    const maya = confirmed.playerSlots[1];
    const sam = confirmed.playerSlots[2];

    expect(leo.cardId).toBe('hallway_tackle');
    expect(leo.baseAtk).toBe(getCardById('hallway_tackle').baseAtk);
    expect(leo.currentAtk).toBe(4);
    expect(leo.hasTaunt).toBe(false);
    expect(leo.shieldTokens).toBe(4);
    expect(leo.drawnCardIds).toEqual([]);
    expect(leo.pickedCardId).toBeNull();
    expect(leo.discardPile).toEqual(['hallway_tackle']);
    expect(leo.drawPile).not.toContain('hallway_tackle');
    expect(leo.drawPile).toContain('quick_jab');
    expect(leo.drawPile).toHaveLength(5);

    expect(maya.cardId).toBe('lunch_tray_guard');
    expect(maya.baseAtk).toBe(0);
    expect(maya.currentAtk).toBe(0);
    expect(maya.hasTaunt).toBe(false);
    expect(maya.shieldTokens).toBe(2);
    expect(maya.discardPile).toEqual(['lunch_tray_guard']);
    expect(maya.drawPile).toHaveLength(5);

    expect(sam.cardId).toBe('underdog_spirit');
    expect(sam.baseAtk).toBe(2);
    expect(sam.currentAtk).toBe(2);
    expect(sam.shieldTokens).toBe(3);
    expect(sam.discardPile).toEqual(['underdog_spirit']);

    expect(confirmed.enemySlots.map((e) => e.order)).toEqual([1, 2, 3]);
    for (const enemy of confirmed.enemySlots) {
      expect(enemy.targetIndex).not.toBeNull();
    }
  });

  it('computes UNDERDOG currentAtk on confirm when an ally is KO and assigns enemy orders skipping KO enemies', () => {
    let state = createFreshBattle();
    state = updatePlayerSlot(state, 'leo', (slot) => ({
      ...slot,
      isKnockedOut: true,
      currentHp: 0,
      drawnCardIds: [],
      pickedCardId: null,
    }));
    state = updatePlayerSlot(state, 'maya', (slot) => ({
      ...slot,
      drawnCardIds: ['binder_bash', 'focus_lens'],
    }));
    state = updatePlayerSlot(state, 'sam', (slot) => ({
      ...slot,
      drawnCardIds: ['underdog_spirit', 'tripwire'],
    }));
    state = {
      ...state,
      enemySlots: state.enemySlots.map((enemy, idx) =>
        idx === 0 ? { ...enemy, isKnockedOut: true, currentHp: 0 } : enemy
      ),
    };

    state = selectRoundCard(state, 'maya', 'binder_bash');
    state = selectRoundCard(state, 'sam', 'underdog_spirit');

    const confirmed = confirmRoundCardSelections(state);

    const sam = confirmed.playerSlots[2];
    expect(sam.baseAtk).toBe(2);
    expect(sam.currentAtk).toBe(4);

    expect(confirmed.enemySlots[0].order).toBeNull();
    expect(confirmed.enemySlots[0].targetIndex).toBeNull();
    expect(confirmed.enemySlots[1].order).toBe(1);
    expect(confirmed.enemySlots[2].order).toBe(2);
    expect(confirmed.enemySlots[1].currentAtk).toBe(
      getCardById('hall_pass_check').baseAtk + 1
    );
  });

  it('removes only one copy when drawPile contains duplicate card IDs', () => {
    let state = createFreshBattle({
      leo: {
        deck: [
          'quick_jab',
          'quick_jab',
          'hallway_tackle',
          'pocket_sand',
          'rally_shout',
          'monkey_bars_drop',
        ],
      },
    });
    state = updatePlayerSlot(state, 'leo', (slot) => ({
      ...slot,
      drawnCardIds: ['quick_jab', 'hallway_tackle'],
    }));

    state = selectRoundCard(state, 'leo', 'quick_jab');
    state = selectRoundCard(state, 'maya', state.playerSlots[1].drawnCardIds[0]);
    state = selectRoundCard(state, 'sam', state.playerSlots[2].drawnCardIds[0]);

    const confirmed = confirmRoundCardSelections(state);
    const leo = confirmed.playerSlots[0];

    expect(leo.drawPile.filter((id) => id === 'quick_jab')).toHaveLength(1);
    expect(leo.drawPile).toHaveLength(5);
    expect(leo.discardPile).toEqual(['quick_jab']);
  });

  it('updates hasTaunt when gaining Taunt and when losing Taunt on a subsequent round, and updates enemy targeting accordingly', () => {
    let state = createFreshBattle({
      maya: { activeCardId: 'binder_bash' },
    });
    expect(state.playerSlots[1].hasTaunt).toBe(false);

    state = updatePlayerSlot(state, 'leo', (slot) => ({
      ...slot,
      currentHp: 2,
      drawnCardIds: ['strike_vanguard', 'quick_jab'],
    }));
    state = updatePlayerSlot(state, 'maya', (slot) => ({
      ...slot,
      drawnCardIds: ['shield_wall', 'binder_bash'],
    }));
    state = updatePlayerSlot(state, 'sam', (slot) => ({
      ...slot,
      drawnCardIds: ['tripwire', 'smoke_bomb'],
    }));

    state = selectRoundCard(state, 'leo', 'strike_vanguard');
    state = selectRoundCard(state, 'maya', 'shield_wall');
    state = selectRoundCard(state, 'sam', 'tripwire');

    const round1 = confirmRoundCardSelections(state);
    expect(round1.playerSlots[1].hasTaunt).toBe(true);
    expect(round1.enemySlots.every((e) => e.targetIndex === 1)).toBe(true);

    let round2 = startRound(round1, 2);
    round2 = updatePlayerSlot(round2, 'leo', (slot) => ({
      ...slot,
      drawnCardIds: ['quick_jab', 'pocket_sand'],
    }));
    round2 = updatePlayerSlot(round2, 'maya', (slot) => ({
      ...slot,
      drawnCardIds: ['binder_bash', 'focus_lens'],
    }));
    round2 = updatePlayerSlot(round2, 'sam', (slot) => ({
      ...slot,
      drawnCardIds: ['smoke_bomb', 'prank_caller'],
    }));

    round2 = selectRoundCard(round2, 'leo', 'quick_jab');
    round2 = selectRoundCard(round2, 'maya', 'binder_bash');
    round2 = selectRoundCard(round2, 'sam', 'smoke_bomb');

    const round2Confirmed = confirmRoundCardSelections(round2);
    expect(round2Confirmed.playerSlots[1].hasTaunt).toBe(false);
    expect(round2Confirmed.enemySlots.every((e) => e.targetIndex === 0)).toBe(
      true
    );
  });

  it.each<CombatPhase>(['PLAYER_TURN', 'ENEMY_TURN', 'RESOLUTION'])(
    'is a no-op without throwing when phase is %s',
    (phase) => {
      const base = createFreshBattle();
      const wrongPhase: BattleState = { ...base, phase };
      const result = confirmRoundCardSelections(wrongPhase);

      expect(result).toBe(wrongPhase);
    }
  );

  it.each<'PLAYER' | 'ENEMY'>(['PLAYER', 'ENEMY'])(
    'is a no-op without throwing when winner is %s even during CARD_PICK',
    (winner) => {
      const base = createFreshBattle();
      const finished: BattleState = { ...base, phase: 'CARD_PICK', winner };
      const result = confirmRoundCardSelections(finished);

      expect(result).toBe(finished);
    }
  );
});

describe('CardPickScreen — SSR Rendering', () => {
  function renderScreen(battle: BattleState, encounterIndex = 0): string {
    return renderToStaticMarkup(
      React.createElement(CardPickScreen, {
        battle,
        encounter: ENCOUNTER_CATALOG[encounterIndex],
        onSelectCard: () => {},
        onUndoKid: () => {},
        onStartRound: () => {},
        onOpenSettings: () => {},
      })
    );
  }

  it('renders round and stage header, living kid HP pills, drawn cards, and hides START ROUND until all living kids pick', () => {
    let battle = createFreshBattle({}, 1);
    battle = updatePlayerSlot(battle, 'leo', (slot) => ({
      ...slot,
      currentHp: 5,
    }));

    const html = renderScreen(battle, 1);

    expect(html).toContain('ROUND 1');
    expect(html).toContain('Stage 2 • Math Olympians');
    expect(html).toContain('Tap 1 card per hero • Hold any card for details');
    expect(html).toContain('aria-label="Open Settings"');
    expect(html).toContain('5/8');
    expect(html).toContain('9/9');
    expect(html).toContain('7/7');
    expect(html).toContain('Pick 1 of 2');
    expect(html).not.toContain('START ROUND');
    expect(html).not.toContain('KNOCKED OUT');

    for (const slot of battle.playerSlots) {
      for (const cardId of slot.drawnCardIds) {
        expect(html).toContain(getCardById(cardId).name);
      }
    }
  });

  it('shows Undo, selected badge, dimmed unchosen card for picked kids, and keeps START ROUND hidden until the last living kid picks', () => {
    let battle = createFreshBattle();
    battle = selectRoundCard(battle, 'leo', battle.playerSlots[0].drawnCardIds[0]);
    battle = selectRoundCard(battle, 'maya', battle.playerSlots[1].drawnCardIds[1]);

    const partialHtml = renderScreen(battle);
    expect(partialHtml).toContain('↩ Undo');
    expect(partialHtml).toContain('is-locked');
    expect(partialHtml).toContain('is-selected');
    expect(partialHtml).toContain('is-dimmed');
    expect(partialHtml).toContain('✓');
    expect(partialHtml).toContain('Pick 1 of 2');
    expect(partialHtml).not.toContain('START ROUND');

    battle = selectRoundCard(battle, 'sam', battle.playerSlots[2].drawnCardIds[0]);
    const readyHtml = renderScreen(battle);
    expect(readyHtml).toContain('▶ START ROUND 1');
    expect(readyHtml).not.toContain('Pick 1 of 2');
  });

  it('renders KNOCKED OUT row for KO kids and shows START ROUND once all remaining living kids pick', () => {
    let battle = startRound(createFreshBattle(), 3);
    battle = updatePlayerSlot(battle, 'maya', (slot) => ({
      ...slot,
      isKnockedOut: true,
      currentHp: 0,
      drawnCardIds: [],
      pickedCardId: null,
    }));

    const beforePickingHtml = renderScreen(battle);
    expect(beforePickingHtml).toContain('ROUND 3');
    expect(beforePickingHtml).toContain('card-pick-row is-ko');
    expect(beforePickingHtml).toContain('KNOCKED OUT');
    expect(beforePickingHtml).toContain('Out for the rest of this battle');
    expect(beforePickingHtml).toContain('8/8');
    expect(beforePickingHtml).not.toContain('0/9');
    expect(beforePickingHtml).not.toContain('START ROUND');

    battle = selectRoundCard(battle, 'leo', battle.playerSlots[0].drawnCardIds[0]);
    const onePickedHtml = renderScreen(battle);
    expect(onePickedHtml).not.toContain('START ROUND');

    battle = selectRoundCard(battle, 'sam', battle.playerSlots[2].drawnCardIds[0]);
    const allLivingPickedHtml = renderScreen(battle);
    expect(allLivingPickedHtml).toContain('▶ START ROUND 3');
    expect(allLivingPickedHtml).toContain('KNOCKED OUT');
  });

  it('hides START ROUND when all kids are knocked out', () => {
    let battle = createFreshBattle();
    battle = {
      ...battle,
      playerSlots: battle.playerSlots.map((slot) => ({
        ...slot,
        isKnockedOut: true,
        currentHp: 0,
        drawnCardIds: [],
        pickedCardId: null,
      })),
    };

    const html = renderScreen(battle);
    expect(html).toContain('KNOCKED OUT');
    expect(html).not.toContain('START ROUND');
  });
});
