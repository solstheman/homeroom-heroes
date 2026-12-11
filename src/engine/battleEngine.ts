import {
  BattleState,
  BattleStateSnapshot,
  BattleSlot,
  BattleEvent,
  SquadMember,
  EncounterDefinition,
} from '../models/types';
import { getCardById, getKidById, isShieldCard } from '../data/catalogs';

export interface EnemyIntentInfo {
  enemyIndex: number;
  order: 1 | 2 | 3 | null;
  intentKind: 'ATTACK' | 'SHIELD';
  rawTargetIndex: number | null;
  effectiveTargetIndex: number | null;
  isRedirectedByTaunt: boolean;
  projectedDamage: number;
  projectedShield: number;
  buffTargetIndex: number | null;
  buffAmount: number;
}

export type NextActionBonusKind =
  | 'ORDER_BONUS'
  | 'RALLY_BUFF'
  | 'PRISTINE_BONUS'
  | 'EXECUTE_BONUS'
  | 'PUNISH_SLOW';

export interface NextActionBonusBadge {
  kind: NextActionBonusKind;
  label: string;
  bonusValue: number;
  isTargetConditional: boolean;
}

export interface PlayerNextActionPreview {
  nextOrder: 1 | 2 | 3;
  baseEffectiveAtk: number;
  projectedAtk: number;
  orderBonus: number;
  rallyBonus: number;
  pristineBonus: number;
  executeBonus: number;
  punishSlowBonus: number;
  totalBonus: number;
  badges: NextActionBonusBadge[];
}

export interface EnemyTargetBonusPreview {
  enemyIndex: number;
  bonusDamage: number;
  projectedDamage: number;
  badges: NextActionBonusBadge[];
}

/**
 * Computes a slot's effective ATK from baseAtk, UNDERDOG, ORDER_BONUS, and roundAtkModifier.
 */
function computeEffectiveAtk(
  slot: BattleSlot,
  sideSlots: BattleSlot[],
  includeOrderBonus: boolean
): number {
  if (slot.isKnockedOut) return slot.baseAtk;

  const card = getCardById(slot.cardId);
  if (isShieldCard(card) || card.baseAtk <= 0) {
    return 0;
  }

  const knockedOutCount = sideSlots.filter((s) => s.isKnockedOut).length;
  let atk = card.baseAtk + slot.roundAtkModifier;

  if (
    includeOrderBonus &&
    card.ability?.trigger === 'ORDER_BONUS' &&
    card.ability.orderCondition === slot.order
  ) {
    atk += card.ability.value;
  }

  if (
    card.ability?.trigger === 'PASSIVE' &&
    card.ability.effectType === 'UNDERDOG'
  ) {
    atk += card.ability.value * knockedOutCount;
  }

  return Math.max(1, atk);
}

/**
 * Refreshes currentAtk across all slots on a side without duplicating modifiers.
 */
function refreshSideAtks(slots: BattleSlot[]): BattleSlot[] {
  return slots.map((slot) => ({
    ...slot,
    currentAtk: computeEffectiveAtk(slot, slots, slot.order !== null),
  }));
}

export const DEFAULT_ROUND_CARD_CHOICES = 2;

function shuffleCards(cards: string[]): string[] {
  const pool = [...cards];
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool;
}

/**
 * Draws `choiceCount` distinct choices from `drawPile`.
 * When `drawPile` has fewer than `choiceCount` cards, keeps all remaining cards,
 * shuffles `discardPile`, draws the remainder from it, and replenishes `drawPile`.
 */
function drawRoundChoices(
  drawPile: string[],
  discardPile: string[],
  choiceCount = DEFAULT_ROUND_CARD_CHOICES
): { drawnCardIds: string[]; drawPile: string[]; discardPile: string[] } {
  if (drawPile.length >= choiceCount) {
    const shuffledDraw = shuffleCards(drawPile);
    return {
      drawnCardIds: shuffledDraw.slice(0, choiceCount),
      drawPile: [...drawPile],
      discardPile: [...discardPile],
    };
  }

  const remaining = shuffleCards(drawPile);
  const reshuffledDiscard = shuffleCards(discardPile);
  const needed = Math.max(0, choiceCount - remaining.length);
  const fromDiscard = reshuffledDiscard.slice(0, needed);

  return {
    drawnCardIds: [...remaining, ...fromDiscard],
    drawPile: [...remaining, ...reshuffledDiscard],
    discardPile: [],
  };
}

function cloneBattleSlot(slot: BattleSlot): BattleSlot {
  return {
    ...slot,
    deck: [...slot.deck],
    drawPile: [...slot.drawPile],
    discardPile: [...slot.discardPile],
    drawnCardIds: [...slot.drawnCardIds],
  };
}

/**
 * Creates a flat, JSON-serializable snapshot of BattleState (excluding roundHistory) for Undo.
 */
function createSnapshot(state: BattleState): BattleStateSnapshot {
  return {
    round: state.round,
    phase: state.phase,
    playerSlots: state.playerSlots.map(cloneBattleSlot),
    enemySlots: state.enemySlots.map(cloneBattleSlot),
    combatLog: [...state.combatLog],
    winner: state.winner,
    events: state.events ? state.events.map((e) => ({ ...e })) : [],
    playerActionsTaken: state.playerActionsTaken,
    pendingPlayerAtkBuff: state.pendingPlayerAtkBuff,
    pendingEnemyAtkBuff: state.pendingEnemyAtkBuff,
  };
}

/**
 * Initializes a new battle from a player squad and an encounter definition,
 * starting Round 1 in CARD_PICK where each living kid chooses between 2 drawn cards.
 */
export function initBattle(
  squad: SquadMember[],
  encounter: EncounterDefinition
): BattleState {
  const playerSlots: BattleSlot[] = squad.map((member) => {
    const card = getCardById(member.activeCardId);
    const hasTaunt =
      card.ability?.trigger === 'PASSIVE' && card.ability.effectType === 'TAUNT';

    const maxHp = member.baseDef ?? getKidById(member.kidId).baseDef;

    return {
      kidId: member.kidId,
      name: member.name,
      cardId: card.id,
      deck: [...member.deck],
      drawPile: [...member.deck],
      discardPile: [],
      drawnCardIds: [],
      pickedCardId: null,
      baseAtk: card.baseAtk,
      currentAtk: card.baseAtk,
      baseDef: maxHp,
      currentHp: maxHp,
      shieldTokens: 0,
      isKnockedOut: false,
      order: null,
      targetIndex: null,
      hasTaunt,
      isAlly: true,
      hasActed: false,
      roundAtkModifier: 0,
      hitsTakenThisRound: 0,
    };
  });

  const enemySlots: BattleSlot[] = encounter.enemies.map((enemy) => {
    const card = getCardById(enemy.cardId);
    const hasTaunt =
      card.ability?.trigger === 'PASSIVE' && card.ability.effectType === 'TAUNT';

    return {
      kidId: enemy.kidId,
      name: enemy.name,
      cardId: card.id,
      deck: [],
      drawPile: [],
      discardPile: [],
      drawnCardIds: [],
      pickedCardId: null,
      baseAtk: card.baseAtk,
      currentAtk: card.baseAtk,
      baseDef: enemy.baseDef,
      currentHp: enemy.baseDef,
      shieldTokens: 0,
      isKnockedOut: false,
      order: null,
      targetIndex: null,
      hasTaunt,
      isAlly: false,
      hasActed: false,
      roundAtkModifier: 0,
      hitsTakenThisRound: 0,
    };
  });

  const baseState: BattleState = {
    round: 1,
    phase: 'CARD_PICK',
    playerSlots,
    enemySlots,
    combatLog: [
      `Battle started: 3v3 Clash vs ${encounter.name} (${encounter.subtitle})!`,
    ],
    winner: null,
    events: [],
    playerActionsTaken: 0,
    pendingPlayerAtkBuff: 0,
    pendingEnemyAtkBuff: 0,
    roundHistory: [],
  };

  return startRound(baseState, 1);
}

/**
 * AI commits top-down orders (1, 2, 3 from slot 0 -> 1 -> 2) and targets for living enemies.
 */
export function generateEnemyPlan(state: BattleState): BattleState {
  const livingEnemyIndices = state.enemySlots
    .map((s, idx) => (s.isKnockedOut ? -1 : idx))
    .filter((idx) => idx !== -1);

  const livingPlayerIndices = state.playerSlots
    .map((s, idx) => (s.isKnockedOut ? -1 : idx))
    .filter((idx) => idx !== -1);

  if (livingPlayerIndices.length === 0 || livingEnemyIndices.length === 0) {
    return state;
  }

  const availableOrders: (1 | 2 | 3)[] = [1, 2, 3];
  const tauntPlayerIdx = state.playerSlots.findIndex(
    (s) => !s.isKnockedOut && s.hasTaunt
  );

  const nextEnemySlots = state.enemySlots.map((slot, idx) => {
    if (slot.isKnockedOut) {
      return { ...slot, order: null, targetIndex: null };
    }

    const enemyLivingRank = livingEnemyIndices.indexOf(idx);
    const order = availableOrders[enemyLivingRank];
    const enemyCard = getCardById(slot.cardId);

    let targetIndex: number;
    if (isShieldCard(enemyCard)) {
      let bestAlly = livingEnemyIndices[0];
      let bestScore = -Infinity;
      for (const eIdx of livingEnemyIndices) {
        const ally = state.enemySlots[eIdx];
        const missingHealthRatio = (ally.baseDef - ally.currentHp) / ally.baseDef;
        const tauntBonus = ally.hasTaunt ? 0.35 : 0;
        const teammateBonus = eIdx !== idx ? 0.05 : 0;
        const score = missingHealthRatio + tauntBonus + teammateBonus;
        if (score > bestScore) {
          bestScore = score;
          bestAlly = eIdx;
        }
      }
      targetIndex = bestAlly;
    } else if (tauntPlayerIdx !== -1) {
      targetIndex = tauntPlayerIdx;
    } else {
      let bestTarget = livingPlayerIndices[0];
      let closestToDeath = -Infinity;
      for (const pIdx of livingPlayerIndices) {
        const pSlot = state.playerSlots[pIdx];
        const missingHealthRatio =
          (pSlot.baseDef - pSlot.currentHp) / pSlot.baseDef;
        if (missingHealthRatio > closestToDeath) {
          closestToDeath = missingHealthRatio;
          bestTarget = pIdx;
        }
      }
      targetIndex = bestTarget;
    }

    return {
      ...slot,
      order,
      targetIndex,
    };
  });

  return {
    ...state,
    enemySlots: refreshSideAtks(nextEnemySlots),
  };
}

/**
 * Starts a round in CARD_PICK: resets per-round action flags & modifiers,
 * and draws `choiceCount` cards from each living player kid's remaining drawPile
 * (reshuffling discardPile when needed).
 */
export function startRound(
  state: BattleState,
  roundNumber: number,
  choiceCount = DEFAULT_ROUND_CARD_CHOICES
): BattleState {
  const resetPlayerSlots = refreshSideAtks(
    state.playerSlots.map((s) => {
      if (s.isKnockedOut) {
        return {
          ...s,
          order: null,
          targetIndex: null,
          hasActed: false,
          roundAtkModifier: 0,
          hitsTakenThisRound: 0,
          shieldTokens: 0,
          drawnCardIds: [],
          pickedCardId: null,
        };
      }

      const drawn = drawRoundChoices(s.drawPile, s.discardPile, choiceCount);
      return {
        ...s,
        order: null,
        targetIndex: null,
        hasActed: false,
        roundAtkModifier: 0,
        hitsTakenThisRound: 0,
        shieldTokens: 0,
        drawPile: drawn.drawPile,
        discardPile: drawn.discardPile,
        drawnCardIds: drawn.drawnCardIds,
        pickedCardId: null,
      };
    })
  );

  const resetEnemySlots = refreshSideAtks(
    state.enemySlots.map((s) => ({
      ...s,
      order: null,
      targetIndex: null,
      hasActed: false,
      roundAtkModifier: 0,
      hitsTakenThisRound: 0,
      shieldTokens: s.isKnockedOut ? 0 : s.shieldTokens,
      drawnCardIds: [],
      pickedCardId: null,
    }))
  );

  return {
    ...state,
    round: roundNumber,
    phase: 'CARD_PICK',
    playerSlots: resetPlayerSlots,
    enemySlots: resetEnemySlots,
    playerActionsTaken: 0,
    pendingPlayerAtkBuff: 0,
    pendingEnemyAtkBuff: 0,
    roundHistory: [],
    events: [
      ...(state.events || []),
      {
        type: 'PHASE_CHANGE',
        description: `Round ${roundNumber} Card Selection begins.`,
      },
    ],
  };
}

/**
 * Selects (or toggles off if already selected) one of the drawn cards for a living kid during CARD_PICK.
 */
export function selectRoundCard(
  state: BattleState,
  kidId: string,
  cardId: string
): BattleState {
  if (state.phase !== 'CARD_PICK' || state.winner !== null) {
    return state;
  }

  const nextPlayerSlots = state.playerSlots.map((slot) => {
    if (slot.kidId !== kidId || slot.isKnockedOut) return slot;
    if (!slot.drawnCardIds.includes(cardId)) {
      throw new Error(`Card '${cardId}' was not drawn for '${kidId}'.`);
    }
    return {
      ...slot,
      pickedCardId: slot.pickedCardId === cardId ? null : cardId,
    };
  });

  return {
    ...state,
    playerSlots: nextPlayerSlots,
  };
}

/**
 * Undoes a kid's card choice during CARD_PICK so the player can pick again.
 */
export function undoRoundCardSelection(
  state: BattleState,
  kidId: string
): BattleState {
  if (state.phase !== 'CARD_PICK' || state.winner !== null) {
    return state;
  }

  const nextPlayerSlots = state.playerSlots.map((slot) =>
    slot.kidId === kidId ? { ...slot, pickedCardId: null } : slot
  );

  return {
    ...state,
    playerSlots: nextPlayerSlots,
  };
}

/**
 * Locks in all living kids' picked cards (moving each used card from drawPile to discardPile),
 * commits top-down enemy intents, and transitions from CARD_PICK to PLAYER_TURN.
 */
export function confirmRoundCardSelections(state: BattleState): BattleState {
  if (state.phase !== 'CARD_PICK' || state.winner !== null) {
    return state;
  }

  const allLivingPicked = state.playerSlots.every(
    (s) => s.isKnockedOut || s.pickedCardId !== null
  );
  if (!allLivingPicked) {
    throw new Error('All living kids must choose a card before starting the round.');
  }

  const equippedPlayerSlots = refreshSideAtks(
    state.playerSlots.map((slot) => {
      if (slot.isKnockedOut || !slot.pickedCardId) return slot;

      const card = getCardById(slot.pickedCardId);
      const hasTaunt =
        card.ability?.trigger === 'PASSIVE' &&
        card.ability.effectType === 'TAUNT';

      const pickedIdx = slot.drawPile.indexOf(slot.pickedCardId);
      const nextDrawPile =
        pickedIdx !== -1
          ? slot.drawPile.filter((_, idx) => idx !== pickedIdx)
          : [...slot.drawPile];
      const nextDiscardPile = [...slot.discardPile, slot.pickedCardId];

      return {
        ...slot,
        cardId: card.id,
        baseAtk: card.baseAtk,
        shieldTokens: 0,
        hasTaunt,
        drawPile: nextDrawPile,
        discardPile: nextDiscardPile,
        drawnCardIds: [],
        pickedCardId: null,
      };
    })
  );

  const playerTurnState: BattleState = {
    ...state,
    phase: 'PLAYER_TURN',
    playerSlots: equippedPlayerSlots,
    events: [
      ...(state.events || []),
      {
        type: 'PHASE_CHANGE',
        description: `Round ${state.round} Player Turn begins.`,
      },
    ],
  };

  return generateEnemyPlan(playerTurnState);
}

/**
 * Executes a single player kid's attack on an enemy target immediately.
 * Pushes a pre-action snapshot onto `roundHistory` so future Undo is deterministic.
 */
export function executePlayerAction(
  state: BattleState,
  kidId: string,
  targetIndex: number
): BattleState {
  if (state.phase !== 'PLAYER_TURN' || state.winner !== null) {
    throw new Error('Player actions can only be executed during PLAYER_TURN.');
  }

  const attackerIdx = state.playerSlots.findIndex((s) => s.kidId === kidId);
  if (attackerIdx === -1) {
    throw new Error(`Player kid '${kidId}' not found.`);
  }

  const attacker = state.playerSlots[attackerIdx];
  if (attacker.isKnockedOut) {
    throw new Error(`Player kid '${kidId}' is knocked out.`);
  }
  if (attacker.hasActed) {
    throw new Error(`Player kid '${kidId}' has already acted this round.`);
  }

  const attackerCard = getCardById(attacker.cardId);
  const snapshot = createSnapshot(state);
  const nextHistory = [...state.roundHistory, snapshot];

  const assignedOrder = Math.min(3, state.playerActionsTaken + 1) as 1 | 2 | 3;
  const events: BattleEvent[] = [...(state.events || [])];
  const combatLog = [...state.combatLog];

  if (isShieldCard(attackerCard)) {
    const allyTarget = state.playerSlots[targetIndex];
    if (!allyTarget || allyTarget.isKnockedOut) {
      throw new Error(
        `Shield target index '${targetIndex}' is invalid or knocked out.`
      );
    }

    const shieldAmount = attackerCard.shield ?? 0;
    const nextPlayerSlots = state.playerSlots.map((s, idx) => {
      if (idx === attackerIdx && idx === targetIndex) {
        return {
          ...s,
          order: assignedOrder,
          targetIndex,
          hasActed: true,
          shieldTokens: s.shieldTokens + shieldAmount,
        };
      }
      if (idx === attackerIdx) {
        return {
          ...s,
          order: assignedOrder,
          targetIndex,
          hasActed: true,
        };
      }
      if (idx === targetIndex) {
        return {
          ...s,
          shieldTokens: s.shieldTokens + shieldAmount,
        };
      }
      return { ...s };
    });

    const updatedTarget = nextPlayerSlots[targetIndex];
    events.push({
      type: 'SHIELD',
      actorSide: 'PLAYER',
      actorIndex: attackerIdx,
      targetSide: 'PLAYER',
      targetIndex,
      amount: shieldAmount,
      description: `${attacker.name} shielded ${updatedTarget.name} for +${shieldAmount} (${updatedTarget.shieldTokens} total round shield).`,
    });
    combatLog.push(
      `Action #${assignedOrder}: ${attacker.name} shields ${updatedTarget.name} for +${shieldAmount} 🔰 [${updatedTarget.shieldTokens} round shield].`
    );

    return {
      ...state,
      playerSlots: refreshSideAtks(nextPlayerSlots),
      enemySlots: state.enemySlots.map((s) => ({ ...s })),
      playerActionsTaken: state.playerActionsTaken + 1,
      roundHistory: nextHistory,
      events,
      combatLog,
    };
  }

  const target = state.enemySlots[targetIndex];
  if (!target || target.isKnockedOut) {
    throw new Error(`Target index '${targetIndex}' is invalid or knocked out.`);
  }

  let workingPlayerSlots = state.playerSlots.map((s) => ({ ...s }));
  let pendingPlayerAtkBuff = state.pendingPlayerAtkBuff;

  const actingSlot = workingPlayerSlots[attackerIdx];
  actingSlot.order = assignedOrder;
  actingSlot.targetIndex = targetIndex;
  actingSlot.hasActed = true;

  if (pendingPlayerAtkBuff > 0) {
    actingSlot.roundAtkModifier += pendingPlayerAtkBuff;
    events.push({
      type: 'BUFF',
      actorSide: 'PLAYER',
      actorIndex: attackerIdx,
      amount: pendingPlayerAtkBuff,
      description: `${actingSlot.name} receives +${pendingPlayerAtkBuff} ATK from Rally!`,
    });
    combatLog.push(
      `${actingSlot.name} gains +${pendingPlayerAtkBuff} ATK from ally buff!`
    );
    pendingPlayerAtkBuff = 0;
  }

  workingPlayerSlots = refreshSideAtks(workingPlayerSlots);

  const preparedState: BattleState = {
    ...state,
    playerSlots: workingPlayerSlots,
    enemySlots: state.enemySlots.map((s) => ({ ...s })),
    playerActionsTaken: state.playerActionsTaken + 1,
    pendingPlayerAtkBuff,
    roundHistory: nextHistory,
    events,
    combatLog,
  };

  const attackResult = resolveSingleAttack(preparedState, 'PLAYER', attackerIdx);
  const afterKoState = applyImmediateKnockouts(attackResult.state);
  return evaluateBattleWinner(afterKoState);
}

/**
 * Returns true if the battle is in PLAYER_TURN with at least one recorded action to undo.
 */
export function canUndoPlayerAction(state: BattleState): boolean {
  return (
    state.phase === 'PLAYER_TURN' &&
    state.winner === null &&
    state.roundHistory.length > 0
  );
}

export function shouldAutoEndPlayerTurn(
  state: BattleState,
  autoEndEnabled: boolean
): boolean {
  if (!autoEndEnabled || state.phase !== 'PLAYER_TURN' || state.winner !== null) {
    return false;
  }

  const livingPlayers = state.playerSlots.filter((s) => !s.isKnockedOut);
  if (livingPlayers.length === 0) {
    return false;
  }

  return livingPlayers.every((s) => s.hasActed);
}

export function getPlayerNextActionPreview(
  state: BattleState,
  kidId: string
): PlayerNextActionPreview | null {
  if (state.phase !== 'PLAYER_TURN' || state.winner !== null) {
    return null;
  }

  const slot = state.playerSlots.find((s) => s.kidId === kidId);
  if (!slot || slot.isKnockedOut || slot.hasActed) {
    return null;
  }

  const card = getCardById(slot.cardId);
  if (isShieldCard(card)) {
    return null;
  }

  const nextOrder = Math.min(3, state.playerActionsTaken + 1) as 1 | 2 | 3;
  const badges: NextActionBonusBadge[] = [];

  let orderBonus = 0;
  if (
    card.ability?.trigger === 'ORDER_BONUS' &&
    card.ability.orderCondition === nextOrder
  ) {
    orderBonus = card.ability.value;
    const orderTag =
      nextOrder === 1 ? '1ST' : nextOrder === 2 ? '2ND' : '3RD';
    badges.push({
      kind: 'ORDER_BONUS',
      label: `${orderTag} +${orderBonus}`,
      bonusValue: orderBonus,
      isTargetConditional: false,
    });
  }

  const rallyBonus =
    state.pendingPlayerAtkBuff > 0 ? state.pendingPlayerAtkBuff : 0;
  if (rallyBonus > 0) {
    badges.push({
      kind: 'RALLY_BUFF',
      label: `RALLY +${rallyBonus}`,
      bonusValue: rallyBonus,
      isTargetConditional: false,
    });
  }

  let pristineBonus = 0;
  if (
    card.ability?.trigger === 'ON_ATTACK' &&
    card.ability.effectType === 'PRISTINE_BONUS' &&
    slot.currentHp >= slot.baseDef
  ) {
    pristineBonus = card.ability.value;
    badges.push({
      kind: 'PRISTINE_BONUS',
      label: `FULL HP +${pristineBonus}`,
      bonusValue: pristineBonus,
      isTargetConditional: false,
    });
  }

  const hasPierceTaunt =
    card.ability?.trigger === 'ON_ATTACK' &&
    card.ability.effectType === 'PIERCE_TAUNT';
  const enemyTauntIdx = state.enemySlots.findIndex(
    (e) => !e.isKnockedOut && e.hasTaunt
  );
  const reachableEnemies =
    !hasPierceTaunt && enemyTauntIdx !== -1
      ? [state.enemySlots[enemyTauntIdx]]
      : state.enemySlots.filter((e) => !e.isKnockedOut);

  let executeBonus = 0;
  if (
    card.ability?.trigger === 'ON_ATTACK' &&
    card.ability.effectType === 'EXECUTE_BONUS' &&
    reachableEnemies.some((e) => e.currentHp < e.baseDef)
  ) {
    executeBonus = card.ability.value;
    badges.push({
      kind: 'EXECUTE_BONUS',
      label: `EXEC +${executeBonus}`,
      bonusValue: executeBonus,
      isTargetConditional: true,
    });
  }

  let punishSlowBonus = 0;
  if (
    card.ability?.trigger === 'ON_ATTACK' &&
    card.ability.effectType === 'PUNISH_SLOW' &&
    reachableEnemies.some((e) => e.order !== null && e.order > nextOrder)
  ) {
    punishSlowBonus = card.ability.value;
    badges.push({
      kind: 'PUNISH_SLOW',
      label: `FAST +${punishSlowBonus}`,
      bonusValue: punishSlowBonus,
      isTargetConditional: true,
    });
  }

  const simulatedSlot: BattleSlot = {
    ...slot,
    order: nextOrder,
    roundAtkModifier: slot.roundAtkModifier + rallyBonus,
  };
  const projectedAtk = computeEffectiveAtk(
    simulatedSlot,
    state.playerSlots,
    true
  );

  return {
    nextOrder,
    baseEffectiveAtk: slot.currentAtk,
    projectedAtk,
    orderBonus,
    rallyBonus,
    pristineBonus,
    executeBonus,
    punishSlowBonus,
    totalBonus:
      orderBonus + rallyBonus + pristineBonus + executeBonus + punishSlowBonus,
    badges,
  };
}

export function getEnemyTargetBonusPreview(
  state: BattleState,
  kidId: string,
  enemyIndex: number
): EnemyTargetBonusPreview | null {
  if (state.phase !== 'PLAYER_TURN' || state.winner !== null) {
    return null;
  }

  const attacker = state.playerSlots.find((s) => s.kidId === kidId);
  if (!attacker || attacker.isKnockedOut || attacker.hasActed) {
    return null;
  }

  const attackerCard = getCardById(attacker.cardId);
  if (isShieldCard(attackerCard)) {
    return null;
  }

  const target = state.enemySlots[enemyIndex];
  if (!target || target.isKnockedOut) {
    return null;
  }

  const hasPierceTaunt =
    attackerCard.ability?.trigger === 'ON_ATTACK' &&
    attackerCard.ability.effectType === 'PIERCE_TAUNT';
  const enemyTauntIdx = state.enemySlots.findIndex(
    (e) => !e.isKnockedOut && e.hasTaunt
  );
  if (!hasPierceTaunt && enemyTauntIdx !== -1 && enemyTauntIdx !== enemyIndex) {
    return null;
  }

  const nextOrder = Math.min(3, state.playerActionsTaken + 1) as 1 | 2 | 3;
  const badges: NextActionBonusBadge[] = [];
  let bonusDamage = 0;

  if (attackerCard.ability?.trigger === 'ON_ATTACK') {
    if (
      attackerCard.ability.effectType === 'EXECUTE_BONUS' &&
      target.currentHp < target.baseDef
    ) {
      bonusDamage += attackerCard.ability.value;
      badges.push({
        kind: 'EXECUTE_BONUS',
        label: `EXEC +${attackerCard.ability.value}`,
        bonusValue: attackerCard.ability.value,
        isTargetConditional: true,
      });
    }

    if (
      attackerCard.ability.effectType === 'PUNISH_SLOW' &&
      target.order !== null &&
      target.order > nextOrder
    ) {
      bonusDamage += attackerCard.ability.value;
      badges.push({
        kind: 'PUNISH_SLOW',
        label: `FAST +${attackerCard.ability.value}`,
        bonusValue: attackerCard.ability.value,
        isTargetConditional: true,
      });
    }
  }

  if (badges.length === 0) {
    return null;
  }

  const rallyBonus =
    state.pendingPlayerAtkBuff > 0 ? state.pendingPlayerAtkBuff : 0;
  const simulatedSlot: BattleSlot = {
    ...attacker,
    order: nextOrder,
    roundAtkModifier: attacker.roundAtkModifier + rallyBonus,
  };
  simulatedSlot.currentAtk = computeEffectiveAtk(
    simulatedSlot,
    state.playerSlots,
    true
  );
  const projectedDamage = computeAttackDamage(simulatedSlot, target).damage;

  return {
    enemyIndex,
    bonusDamage,
    projectedDamage,
    badges,
  };
}

/**
 * Restores the battle state to immediately before the most recent player action in this round.
 */
export function undoLastPlayerAction(state: BattleState): BattleState {
  if (!canUndoPlayerAction(state)) {
    return state;
  }

  const lastSnapshot = state.roundHistory[state.roundHistory.length - 1];
  return {
    ...lastSnapshot,
    playerSlots: lastSnapshot.playerSlots.map(cloneBattleSlot),
    enemySlots: lastSnapshot.enemySlots.map(cloneBattleSlot),
    combatLog: [...lastSnapshot.combatLog],
    events: lastSnapshot.events ? lastSnapshot.events.map((e) => ({ ...e })) : [],
    roundHistory: state.roundHistory.slice(0, -1),
  };
}

/**
 * Transitions battle from PLAYER_TURN into ENEMY_TURN, clearing roundHistory
 * and expiring any enemy round shields from the previous turn.
 */
export function beginEnemyTurn(state: BattleState): BattleState {
  if (state.phase !== 'PLAYER_TURN' || state.winner !== null) {
    return state;
  }

  return {
    ...state,
    phase: 'ENEMY_TURN',
    enemySlots: state.enemySlots.map((s) => ({
      ...s,
      shieldTokens: 0,
    })),
    roundHistory: [],
    events: [
      ...(state.events || []),
      {
        type: 'PHASE_CHANGE',
        description: `--- Round ${state.round} ENEMY Turn ---`,
      },
    ],
  };
}

/**
 * Executes a single living enemy's committed action by slot index during ENEMY_TURN.
 */
export function executeSingleEnemyAction(
  state: BattleState,
  enemyIndex: number
): BattleState {
  if (state.phase !== 'ENEMY_TURN' || state.winner !== null) {
    return state;
  }

  const enemy = state.enemySlots[enemyIndex];
  if (!enemy || enemy.isKnockedOut || enemy.hasActed) {
    return state;
  }

  const enemyCard = getCardById(enemy.cardId);
  let nextEnemySlots = state.enemySlots.map((s) => ({ ...s }));
  nextEnemySlots[enemyIndex].hasActed = true;

  if (isShieldCard(enemyCard)) {
    let targetIdx = enemy.targetIndex;
    if (targetIdx === null || nextEnemySlots[targetIdx]?.isKnockedOut) {
      targetIdx = nextEnemySlots.findIndex((e) => !e.isKnockedOut);
    }
    if (targetIdx === -1) {
      return state;
    }

    const shieldAmount = enemyCard.shield ?? 0;
    nextEnemySlots[targetIdx].shieldTokens += shieldAmount;
    const shieldedAlly = nextEnemySlots[targetIdx];

    const events = [
      ...(state.events || []),
      {
        type: 'SHIELD' as const,
        actorSide: 'ENEMY' as const,
        actorIndex: enemyIndex,
        targetSide: 'ENEMY' as const,
        targetIndex: targetIdx,
        amount: shieldAmount,
        description: `${enemy.name} shielded ${shieldedAlly.name} for +${shieldAmount} (${shieldedAlly.shieldTokens} total round shield).`,
      },
    ];
    const combatLog = [
      ...state.combatLog,
      `Enemy #${enemyIndex + 1}: ${enemy.name} shields ${shieldedAlly.name} for +${shieldAmount} 🔰 [${shieldedAlly.shieldTokens} round shield].`,
    ];

    return {
      ...state,
      enemySlots: refreshSideAtks(nextEnemySlots),
      events,
      combatLog,
    };
  }

  let pendingEnemyAtkBuff = state.pendingEnemyAtkBuff;
  if (pendingEnemyAtkBuff > 0) {
    nextEnemySlots[enemyIndex].roundAtkModifier += pendingEnemyAtkBuff;
    pendingEnemyAtkBuff = 0;
  }

  nextEnemySlots = refreshSideAtks(nextEnemySlots);

  const preparedState: BattleState = {
    ...state,
    enemySlots: nextEnemySlots,
    pendingEnemyAtkBuff,
  };

  const attackResult = resolveSingleAttack(preparedState, 'ENEMY', enemyIndex);
  const afterKo = applyImmediateKnockouts(attackResult.state);
  return evaluateBattleWinner(afterKo);
}

/**
 * Completes ENEMY_TURN and advances to the next round if neither side has won.
 */
export function finishEnemyTurn(state: BattleState): BattleState {
  if (state.winner !== null) {
    return state;
  }

  const nextRound = state.round + 1;
  return startRound(
    {
      ...state,
      combatLog: [
        ...state.combatLog,
        `--- Round ${nextRound} begins! Surviving kids refresh for action. ---`,
      ],
    },
    nextRound
  );
}

/**
 * Executes all living enemies' committed actions in top-down slot order (0 -> 1 -> 2),
 * checks for battle end, and advances to the next round if both sides remain standing.
 */
export function executeEnemyTurn(state: BattleState): BattleState {
  if (state.phase !== 'PLAYER_TURN' || state.winner !== null) {
    return state;
  }

  let workingState = beginEnemyTurn(state);

  for (let idx = 0; idx < workingState.enemySlots.length; idx++) {
    workingState = executeSingleEnemyAction(workingState, idx);
    if (workingState.winner !== null) {
      return workingState;
    }
  }

  return finishEnemyTurn(workingState);
}

/**
 * Computes a deterministic preview of an enemy's intended action for the current round,
 * including taunt redirection and any ally-buffing effect to the next living teammate below.
 */
export function getEnemyIntentInfo(
  state: BattleState,
  enemyIndex: number
): EnemyIntentInfo | null {
  const enemy = state.enemySlots[enemyIndex];
  if (!enemy || enemy.isKnockedOut) return null;

  const enemyCard = getCardById(enemy.cardId);

  if (isShieldCard(enemyCard)) {
    let effectiveTargetIndex = enemy.targetIndex;
    if (
      effectiveTargetIndex === null ||
      state.enemySlots[effectiveTargetIndex]?.isKnockedOut
    ) {
      const firstLiving = state.enemySlots.findIndex((e) => !e.isKnockedOut);
      effectiveTargetIndex = firstLiving !== -1 ? firstLiving : null;
    }

    return {
      enemyIndex,
      order: enemy.order,
      intentKind: 'SHIELD',
      rawTargetIndex: enemy.targetIndex,
      effectiveTargetIndex,
      isRedirectedByTaunt: false,
      projectedDamage: 0,
      projectedShield: enemyCard.shield ?? 0,
      buffTargetIndex: null,
      buffAmount: 0,
    };
  }

  const hasPierceTaunt =
    enemyCard.ability?.trigger === 'ON_ATTACK' &&
    enemyCard.ability.effectType === 'PIERCE_TAUNT';

  let effectiveTargetIndex = enemy.targetIndex;
  if (
    effectiveTargetIndex !== null &&
    state.playerSlots[effectiveTargetIndex]?.isKnockedOut
  ) {
    const firstLiving = state.playerSlots.findIndex((p) => !p.isKnockedOut);
    effectiveTargetIndex = firstLiving !== -1 ? firstLiving : null;
  }

  let isRedirectedByTaunt = false;
  if (effectiveTargetIndex !== null && !hasPierceTaunt) {
    const tauntIdx = state.playerSlots.findIndex(
      (p) => !p.isKnockedOut && p.hasTaunt
    );
    if (tauntIdx !== -1 && tauntIdx !== effectiveTargetIndex) {
      effectiveTargetIndex = tauntIdx;
      isRedirectedByTaunt = true;
    }
  }

  // Check if this enemy buffs the next living enemy below it in top-down order
  let buffTargetIndex: number | null = null;
  let buffAmount = 0;
  if (
    enemyCard.ability?.trigger === 'ON_ATTACK' &&
    enemyCard.ability.effectType === 'BUFF_NEXT_ALLY'
  ) {
    const nextLivingEnemyIdx = state.enemySlots.findIndex(
      (e, idx) => idx > enemyIndex && !e.isKnockedOut
    );
    if (nextLivingEnemyIdx !== -1) {
      buffTargetIndex = nextLivingEnemyIdx;
      buffAmount = enemyCard.ability.value;
    }
  }

  let projectedDamage = enemy.currentAtk;
  if (effectiveTargetIndex !== null) {
    const target = state.playerSlots[effectiveTargetIndex];
    if (target) {
      projectedDamage = computeAttackDamage(enemy, target).damage;
    }
  }

  return {
    enemyIndex,
    order: enemy.order,
    intentKind: 'ATTACK',
    rawTargetIndex: enemy.targetIndex,
    effectiveTargetIndex,
    isRedirectedByTaunt,
    projectedDamage,
    projectedShield: 0,
    buffTargetIndex,
    buffAmount,
  };
}

/**
 * Pure damage & modifier calculation shared by attack execution and intent preview.
 */
function computeAttackDamage(
  attacker: BattleSlot,
  target: BattleSlot
): { damage: number; triggeredDescriptions: string[] } {
  const attackerCard = getCardById(attacker.cardId);
  const targetCard = getCardById(target.cardId);
  const triggeredDescriptions: string[] = [];

  let damage = attacker.currentAtk;

  if (attackerCard.ability?.trigger === 'ON_ATTACK') {
    if (
      attackerCard.ability.effectType === 'EXECUTE_BONUS' &&
      target.currentHp < target.baseDef
    ) {
      damage += attackerCard.ability.value;
      triggeredDescriptions.push(
        `${attacker.name}'s ${attackerCard.ability.description}`
      );
    }

    if (
      attackerCard.ability.effectType === 'PRISTINE_BONUS' &&
      attacker.currentHp >= attacker.baseDef
    ) {
      damage += attackerCard.ability.value;
      triggeredDescriptions.push(
        `${attacker.name}'s ${attackerCard.ability.description}`
      );
    }

    if (
      attackerCard.ability.effectType === 'PUNISH_SLOW' &&
      target.order !== null &&
      attacker.order !== null &&
      target.order > attacker.order
    ) {
      damage += attackerCard.ability.value;
      triggeredDescriptions.push(
        `${attacker.name}'s ${attackerCard.ability.description}`
      );
    }

    if (attackerCard.ability.effectType === 'LIGHTNING_STRIKE') {
      damage += attackerCard.ability.value;
    }
  }

  if (
    targetCard.ability?.trigger === 'ON_HIT' &&
    targetCard.ability.effectType === 'DAMAGE_REDUCTION'
  ) {
    damage = Math.max(1, damage - targetCard.ability.value);
  }

  if (
    targetCard.ability?.trigger === 'PASSIVE' &&
    targetCard.ability.effectType === 'EVASION_AURA'
  ) {
    damage = Math.max(1, damage - targetCard.ability.value);
  }

  return { damage, triggeredDescriptions };
}

/**
 * Applies incoming damage to a target slot, consuming round shieldTokens before reducing currentHp (clamped at 0).
 */
function applyDamageWithShield(
  slot: BattleSlot,
  rawDamage: number
): { absorbed: number; unblocked: number } {
  const absorbed = Math.min(slot.shieldTokens, rawDamage);
  const unblocked = rawDamage - absorbed;
  slot.shieldTokens -= absorbed;
  slot.currentHp = Math.max(0, slot.currentHp - unblocked);
  return { absorbed, unblocked };
}

interface AttackResolution {
  state: BattleState;
}

function resolveSingleAttack(
  state: BattleState,
  attackerSide: 'PLAYER' | 'ENEMY',
  attackerIdx: number
): AttackResolution {
  const attackers =
    attackerSide === 'PLAYER'
      ? state.playerSlots.map((s) => ({ ...s }))
      : state.enemySlots.map((s) => ({ ...s }));
  const defenders =
    attackerSide === 'PLAYER'
      ? state.enemySlots.map((s) => ({ ...s }))
      : state.playerSlots.map((s) => ({ ...s }));

  const attacker = attackers[attackerIdx];
  if (attacker.isKnockedOut || attacker.targetIndex === null) {
    return { state };
  }

  const events = [...(state.events || [])];
  const logs = [...state.combatLog];
  const attackerCard = getCardById(attacker.cardId);

  let targetIdx = attacker.targetIndex;
  if (defenders[targetIdx]?.isKnockedOut) {
    const firstLiving = defenders.findIndex((d) => !d.isKnockedOut);
    if (firstLiving === -1) {
      return { state };
    }
    targetIdx = firstLiving;
  }

  const hasPierceTaunt =
    attackerCard.ability?.trigger === 'ON_ATTACK' &&
    attackerCard.ability.effectType === 'PIERCE_TAUNT';

  if (!hasPierceTaunt) {
    const tauntIdx = defenders.findIndex((d) => !d.isKnockedOut && d.hasTaunt);
    if (tauntIdx !== -1 && tauntIdx !== targetIdx) {
      events.push({
        type: 'TAUNT_INTERCEPT',
        actorSide: attackerSide === 'PLAYER' ? 'ENEMY' : 'PLAYER',
        actorIndex: tauntIdx,
        description: `${defenders[tauntIdx].name} intercepted the attack with Taunt!`,
      });
      logs.push(
        `${defenders[tauntIdx].name} intercepted ${attacker.name}'s attack!`
      );
      targetIdx = tauntIdx;
    }
  }

  const target = defenders[targetIdx];
  const targetCard = getCardById(target.cardId);

  const { damage, triggeredDescriptions } = computeAttackDamage(attacker, target);
  for (const desc of triggeredDescriptions) {
    events.push({ type: 'PASSIVE_TRIGGER', description: desc });
  }

  let nextPendingPlayerBuff = state.pendingPlayerAtkBuff;
  let nextPendingEnemyBuff = state.pendingEnemyAtkBuff;

  if (attackerCard.ability?.trigger === 'ON_ATTACK') {
    if (attackerCard.ability.effectType === 'DEBUFF_TARGET_ATK') {
      target.roundAtkModifier -= attackerCard.ability.value;
      target.currentAtk = computeEffectiveAtk(target, defenders, target.order !== null);
      events.push({
        type: 'BUFF',
        actorSide: attackerSide,
        actorIndex: attackerIdx,
        targetSide: attackerSide === 'PLAYER' ? 'ENEMY' : 'PLAYER',
        targetIndex: targetIdx,
        amount: -attackerCard.ability.value,
        description: `${target.name}'s ATK reduced by ${attackerCard.ability.value}!`,
      });
      logs.push(
        `${target.name}'s ATK dropped by ${attackerCard.ability.value}!`
      );
    }

    if (attackerCard.ability.effectType === 'BUFF_NEXT_ALLY') {
      if (attackerSide === 'PLAYER') {
        nextPendingPlayerBuff += attackerCard.ability.value;
      } else {
        nextPendingEnemyBuff += attackerCard.ability.value;
      }
      events.push({
        type: 'BUFF',
        description: `${attacker.name} rallies the next ally (+${attackerCard.ability.value} ATK)!`,
      });
      logs.push(
        `${attacker.name} grants +${attackerCard.ability.value} ATK to the next ally!`
      );
    }
  }

  const { absorbed, unblocked } = applyDamageWithShield(target, damage);
  target.hitsTakenThisRound += 1;

  const shieldSuffix = absorbed > 0 ? ` (${absorbed} shielded)` : '';

  events.push({
    type: 'ATTACK',
    actorSide: attackerSide,
    actorIndex: attackerIdx,
    targetSide: attackerSide === 'PLAYER' ? 'ENEMY' : 'PLAYER',
    targetIndex: targetIdx,
    amount: damage,
    shieldAbsorbed: absorbed,
    unblockedAmount: unblocked,
    description: `${attacker.name} attacked ${target.name} for ${damage} damage${shieldSuffix} (${target.currentHp}/${target.baseDef} HP).`,
  });

  const actionLabel =
    attackerSide === 'PLAYER' ? `Action #${attacker.order}` : `Enemy #${attackerIdx + 1}`;
  logs.push(
    `${actionLabel}: ${attacker.name} hits ${target.name} for ${damage} damage${shieldSuffix} [${target.currentHp}/${target.baseDef} HP].`
  );

  if (
    targetCard.ability?.trigger === 'ON_HIT' &&
    targetCard.ability.effectType === 'REVENGE'
  ) {
    const revengeDamage = targetCard.ability.value;
    const revengeResult = applyDamageWithShield(attacker, revengeDamage);
    events.push({
      type: 'PASSIVE_TRIGGER',
      actorSide: attackerSide === 'PLAYER' ? 'ENEMY' : 'PLAYER',
      actorIndex: targetIdx,
      targetSide: attackerSide,
      targetIndex: attackerIdx,
      amount: revengeDamage,
      shieldAbsorbed: revengeResult.absorbed,
      unblockedAmount: revengeResult.unblocked,
      description: `${target.name} retaliated with Counter Stance for ${revengeDamage} damage to ${attacker.name}!`,
    });
    logs.push(
      `${target.name} counters for ${revengeDamage} damage against ${attacker.name}!`
    );
  }

  const nextPlayerSlots = attackerSide === 'PLAYER' ? attackers : defenders;
  const nextEnemySlots = attackerSide === 'PLAYER' ? defenders : attackers;

  return {
    state: {
      ...state,
      playerSlots: nextPlayerSlots,
      enemySlots: nextEnemySlots,
      pendingPlayerAtkBuff: nextPendingPlayerBuff,
      pendingEnemyAtkBuff: nextPendingEnemyBuff,
      events,
      combatLog: logs,
    },
  };
}

/**
 * Checks all living slots for lethal damage (currentHp <= 0)
 * immediately after an attack and updates UNDERDOG passives for survivors.
 */
export function applyImmediateKnockouts(state: BattleState): BattleState {
  const events = [...(state.events || [])];
  const combatLog = [...state.combatLog];
  let anyKnockedOut = false;

  const evaluateSide = (
    slots: BattleSlot[],
    side: 'PLAYER' | 'ENEMY'
  ): BattleSlot[] =>
    slots.map((slot, idx) => {
      if (!slot.isKnockedOut && slot.currentHp <= 0) {
        anyKnockedOut = true;
        events.push({
          type: 'KNOCKOUT',
          actorSide: side,
          actorIndex: idx,
          description: `${slot.name}'s card was destroyed! (0/${slot.baseDef} HP)`,
        });
        combatLog.push(
          `KNOCKOUT: ${slot.name} was knocked out! (0/${slot.baseDef} HP)`
        );
        return {
          ...slot,
          currentHp: 0,
          isKnockedOut: true,
          order: null,
          targetIndex: null,
        };
      }
      return slot;
    });

  let nextPlayerSlots = evaluateSide(state.playerSlots, 'PLAYER');
  let nextEnemySlots = evaluateSide(state.enemySlots, 'ENEMY');

  if (anyKnockedOut) {
    nextPlayerSlots = refreshSideAtks(nextPlayerSlots);
    nextEnemySlots = refreshSideAtks(nextEnemySlots);
  }

  return {
    ...state,
    playerSlots: nextPlayerSlots,
    enemySlots: nextEnemySlots,
    events,
    combatLog,
  };
}

/**
 * Evaluates Victory or Defeat immediately after any knockout check.
 */
export function evaluateBattleWinner(state: BattleState): BattleState {
  const allEnemiesDefeated = state.enemySlots.every((s) => s.isKnockedOut);
  const allPlayersDefeated = state.playerSlots.every((s) => s.isKnockedOut);

  if (!allEnemiesDefeated && !allPlayersDefeated) {
    return state;
  }

  const combatLog = [...state.combatLog];
  const events = [...(state.events || [])];

  if (allEnemiesDefeated && !allPlayersDefeated) {
    combatLog.push('VICTORY! All opponents defeated!');
    events.push({
      type: 'PHASE_CHANGE',
      description: 'Victory achieved!',
    });
    return {
      ...state,
      phase: 'RESOLUTION',
      winner: 'PLAYER',
      combatLog,
      events,
    };
  }

  combatLog.push('DEFEAT! All your squad members were knocked out.');
  events.push({
    type: 'PHASE_CHANGE',
    description: 'Squad was defeated.',
  });
  return {
    ...state,
    phase: 'RESOLUTION',
    winner: 'ENEMY',
    combatLog,
    events,
  };
}
