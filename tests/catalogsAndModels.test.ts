import { describe, it, expect } from 'vitest';
import {
  CARD_CATALOG,
  HERO_CATALOG,
  ENCOUNTER_CATALOG,
  getCardById,
  getKidById,
  getEncounterById,
  isShieldCard,
} from '../src/data/catalogs';
import { SquadModel } from '../src/models/squad';
import { getAbilityTagInfo, AbilityTagInfo } from '../src/models/cardUi';
import {
  EMPTY_COMBAT_ANIMATION,
  getSlotMotionAnimate,
  getSlotMotionTransition,
} from '../src/models/combatFeedback';
import { CardAbility, CardDefinition, KidDefinition } from '../src/models/types';

function makeCard(overrides: Partial<CardDefinition> = {}): CardDefinition {
  return {
    id: 'test_card',
    name: 'Test Card',
    baseAtk: 2,
    ability: null,
    flavorText: 'Test flavor.',
    ...overrides,
  };
}

describe('Catalog Data Integrity', () => {
  it('has unique non-empty IDs across CARD_CATALOG, HERO_CATALOG, and ENCOUNTER_CATALOG', () => {
    expect(CARD_CATALOG.length).toBeGreaterThan(0);
    expect(HERO_CATALOG.length).toBeGreaterThan(0);
    expect(ENCOUNTER_CATALOG.length).toBeGreaterThan(0);

    const cardIds = CARD_CATALOG.map((card) => card.id);
    const heroIds = HERO_CATALOG.map((hero) => hero.id);
    const encounterIds = ENCOUNTER_CATALOG.map((encounter) => encounter.id);

    expect(new Set(cardIds).size).toBe(cardIds.length);
    expect(new Set(heroIds).size).toBe(heroIds.length);
    expect(new Set(encounterIds).size).toBe(encounterIds.length);

    for (const id of [...cardIds, ...heroIds, ...encounterIds]) {
      expect(id.trim().length).toBeGreaterThan(0);
    }
  });

  it('gives every hero 6 valid non-boss deck cards, a valid defaultCardId in their deck, and positive baseDef', () => {
    const cardById = new Map(CARD_CATALOG.map((card) => [card.id, card]));

    for (const hero of HERO_CATALOG) {
      expect(hero.baseDef).toBeGreaterThan(0);
      expect(hero.deck).toHaveLength(6);
      expect(new Set(hero.deck).size).toBe(6);
      expect(hero.deck).toContain(hero.defaultCardId);

      for (const cardId of hero.deck) {
        const card = cardById.get(cardId);
        expect(card).toBeDefined();
        expect(card?.isBossOnly).not.toBe(true);
      }

      const defaultCard = cardById.get(hero.defaultCardId);
      expect(defaultCard).toBeDefined();
      expect(defaultCard?.isBossOnly).not.toBe(true);
    }
  });

  it('defines sequential encounter stages 1..4 with 3 valid enemies and positive baseDef each', () => {
    expect(ENCOUNTER_CATALOG).toHaveLength(4);
    expect(ENCOUNTER_CATALOG.map((encounter) => encounter.stage)).toEqual([1, 2, 3, 4]);

    const cardIds = new Set(CARD_CATALOG.map((card) => card.id));
    const allEnemyKidIds: string[] = [];

    for (const encounter of ENCOUNTER_CATALOG) {
      expect(encounter.enemies).toHaveLength(3);

      for (const enemy of encounter.enemies) {
        expect(enemy.kidId.trim().length).toBeGreaterThan(0);
        expect(enemy.name.trim().length).toBeGreaterThan(0);
        expect(enemy.baseDef).toBeGreaterThan(0);
        expect(cardIds.has(enemy.cardId)).toBe(true);
        allEnemyKidIds.push(enemy.kidId);
      }
    }

    expect(new Set(allEnemyKidIds).size).toBe(allEnemyKidIds.length);
  });

  it('enforces that every card is strictly attack-only or shield-only', () => {
    for (const card of CARD_CATALOG) {
      const shieldValue = card.shield ?? 0;
      const isAttackOnly = card.baseAtk > 0 && card.shield === undefined;
      const isShieldOnly = card.baseAtk === 0 && shieldValue > 0;

      expect(isAttackOnly || isShieldOnly).toBe(true);
      expect(isAttackOnly && isShieldOnly).toBe(false);
    }
  });
});

describe('Catalog Lookup Helpers', () => {
  it('getCardById returns the matching card for every catalog entry', () => {
    for (const card of CARD_CATALOG) {
      expect(getCardById(card.id)).toBe(card);
    }
  });

  it('getCardById throws a descriptive error for unknown, empty, whitespace, or wrong-case IDs', () => {
    expect(() => getCardById('nonexistent_card')).toThrowError(
      "Card with id 'nonexistent_card' not found in catalog."
    );
    expect(() => getCardById('')).toThrowError("Card with id '' not found in catalog.");
    expect(() => getCardById('   ')).toThrowError("Card with id '   ' not found in catalog.");
    expect(() => getCardById('STRIKE_VANGUARD')).toThrowError(
      "Card with id 'STRIKE_VANGUARD' not found in catalog."
    );
  });

  it('getKidById returns the matching hero for every catalog entry', () => {
    for (const hero of HERO_CATALOG) {
      expect(getKidById(hero.id)).toBe(hero);
    }
  });

  it('getKidById throws a descriptive error for unknown, empty, or wrong-case IDs', () => {
    expect(() => getKidById('unknown_kid')).toThrowError(
      "Kid with id 'unknown_kid' not found in catalog."
    );
    expect(() => getKidById('')).toThrowError("Kid with id '' not found in catalog.");
    expect(() => getKidById('LEO')).toThrowError("Kid with id 'LEO' not found in catalog.");
  });

  it('getEncounterById returns the matching encounter for every catalog entry', () => {
    for (const encounter of ENCOUNTER_CATALOG) {
      expect(getEncounterById(encounter.id)).toBe(encounter);
    }
  });

  it('getEncounterById throws a descriptive error for unknown, empty, or wrong-case IDs', () => {
    expect(() => getEncounterById('encounter_99')).toThrowError(
      "Encounter with id 'encounter_99' not found in catalog."
    );
    expect(() => getEncounterById('')).toThrowError(
      "Encounter with id '' not found in catalog."
    );
    expect(() => getEncounterById('ENCOUNTER_1')).toThrowError(
      "Encounter with id 'ENCOUNTER_1' not found in catalog."
    );
  });

  it('isShieldCard returns true only when shield is strictly greater than 0', () => {
    expect(isShieldCard(makeCard({ baseAtk: 0, shield: 1 }))).toBe(true);
    expect(isShieldCard(makeCard({ baseAtk: 0, shield: 5 }))).toBe(true);
    expect(isShieldCard(getCardById('lunch_tray_guard'))).toBe(true);
    expect(isShieldCard(getCardById('protractor_ward'))).toBe(true);

    expect(isShieldCard(makeCard({ shield: undefined }))).toBe(false);
    expect(isShieldCard(makeCard({ baseAtk: 0, shield: 0 }))).toBe(false);
    expect(isShieldCard(makeCard({ baseAtk: 0, shield: -1 }))).toBe(false);
    expect(isShieldCard(makeCard({ baseAtk: 2, shield: -10 }))).toBe(false);
    expect(isShieldCard(getCardById('strike_vanguard'))).toBe(false);
  });
});

describe('SquadModel', () => {
  it('builds squadMembers and flattened allCards from HERO_CATALOG', () => {
    const squad = new SquadModel(HERO_CATALOG);

    expect(squad.squadMembers).toHaveLength(HERO_CATALOG.length);
    for (let i = 0; i < HERO_CATALOG.length; i++) {
      const hero = HERO_CATALOG[i];
      const member = squad.squadMembers[i];
      expect(member).toEqual({
        kidId: hero.id,
        name: hero.name,
        deck: hero.deck,
        activeCardId: hero.defaultCardId,
      });
    }

    const expectedAllCards = HERO_CATALOG.flatMap((hero) => hero.deck);
    expect(squad.allCards).toEqual(expectedAllCards);
    expect(squad.allCards).toHaveLength(HERO_CATALOG.length * 6);
  });

  it('defensively clones decks so mutating a member deck does not mutate HERO_CATALOG or allCards', () => {
    const originalDecks = HERO_CATALOG.map((hero) => [...hero.deck]);
    const squad = new SquadModel(HERO_CATALOG);

    expect(squad.squadMembers[0].deck).not.toBe(HERO_CATALOG[0].deck);

    squad.squadMembers[0].deck.push('extra_card');
    squad.squadMembers[0].deck[0] = 'replaced_card';
    squad.squadMembers[1].deck.pop();

    HERO_CATALOG.forEach((hero, index) => {
      expect(hero.deck).toEqual(originalDecks[index]);
    });
    expect(squad.allCards).toEqual(originalDecks.flat());

    squad.allCards.push('mutated_all_cards');
    expect(HERO_CATALOG[0].deck).toEqual(originalDecks[0]);
    expect(squad.squadMembers[2].deck).toEqual(originalDecks[2]);
  });

  it('handles an empty hero list cleanly', () => {
    const squad = new SquadModel([]);

    expect(squad.squadMembers).toEqual([]);
    expect(squad.allCards).toEqual([]);
  });

  it('handles custom hero definitions including empty decks and shared card IDs', () => {
    const customKids: KidDefinition[] = [
      {
        id: 'kid_a',
        name: 'Kid A',
        nickname: 'A',
        color: '#111111',
        baseDef: 5,
        defaultCardId: 'quick_jab',
        deck: ['quick_jab', 'pocket_sand'],
        bio: 'Bio A',
      },
      {
        id: 'kid_b',
        name: 'Kid B',
        nickname: 'B',
        color: '#222222',
        baseDef: 6,
        defaultCardId: 'quick_jab',
        deck: [],
        bio: 'Bio B',
      },
      {
        id: 'kid_c',
        name: 'Kid C',
        nickname: 'C',
        color: '#333333',
        baseDef: 7,
        defaultCardId: 'quick_jab',
        deck: ['quick_jab'],
        bio: 'Bio C',
      },
    ];

    const squad = new SquadModel(customKids);

    expect(squad.squadMembers).toEqual([
      { kidId: 'kid_a', name: 'Kid A', deck: ['quick_jab', 'pocket_sand'], activeCardId: 'quick_jab' },
      { kidId: 'kid_b', name: 'Kid B', deck: [], activeCardId: 'quick_jab' },
      { kidId: 'kid_c', name: 'Kid C', deck: ['quick_jab'], activeCardId: 'quick_jab' },
    ]);
    expect(squad.allCards).toEqual(['quick_jab', 'pocket_sand', 'quick_jab']);
  });
});

describe('getAbilityTagInfo', () => {
  it('maps ORDER_BONUS orderCondition 1, 2, and 3 to 1ST, 2ND, and 3RD with order tone', () => {
    const first = makeCard({
      ability: {
        trigger: 'ORDER_BONUS',
        orderCondition: 1,
        effectType: 'BUFF_ATK',
        value: 2,
        description: 'Act first.',
      },
    });
    const second = makeCard({
      ability: {
        trigger: 'ORDER_BONUS',
        orderCondition: 2,
        effectType: 'BUFF_ATK',
        value: 2,
        description: 'Act second.',
      },
    });
    const third = makeCard({
      ability: {
        trigger: 'ORDER_BONUS',
        orderCondition: 3,
        effectType: 'BUFF_ATK',
        value: 2,
        description: 'Act third.',
      },
    });
    const unspecifiedOrder = makeCard({
      ability: {
        trigger: 'ORDER_BONUS',
        effectType: 'BUFF_ATK',
        value: 2,
        description: 'Default fallback order.',
      },
    });

    expect(getAbilityTagInfo(first)).toEqual({ label: '1ST', tone: 'order' });
    expect(getAbilityTagInfo(second)).toEqual({ label: '2ND', tone: 'order' });
    expect(getAbilityTagInfo(third)).toEqual({ label: '3RD', tone: 'order' });
    expect(getAbilityTagInfo(unspecifiedOrder)).toEqual({ label: '3RD', tone: 'order' });
  });

  it('maps ON_ATTACK, ON_HIT, and PASSIVE triggers to their labels and tones', () => {
    const onAttack = makeCard({
      ability: {
        trigger: 'ON_ATTACK',
        effectType: 'EXECUTE_BONUS',
        value: 2,
        description: 'Execute.',
      },
    });
    const onHit = makeCard({
      ability: {
        trigger: 'ON_HIT',
        effectType: 'REVENGE',
        value: 2,
        description: 'Revenge.',
      },
    });
    const passive = makeCard({
      ability: {
        trigger: 'PASSIVE',
        effectType: 'TAUNT',
        value: 1,
        description: 'Taunt.',
      },
    });

    expect(getAbilityTagInfo(onAttack)).toEqual({ label: 'ATK', tone: 'atk' });
    expect(getAbilityTagInfo(onHit)).toEqual({ label: 'HIT', tone: 'hit' });
    expect(getAbilityTagInfo(passive)).toEqual({ label: 'PASSIVE', tone: 'passive' });
  });

  it('returns SHIELD for shield cards without an ability and prioritizes ability tag when both exist', () => {
    const pureShield = makeCard({ baseAtk: 0, shield: 3, ability: null });
    const shieldWithAbility = makeCard({
      baseAtk: 0,
      shield: 3,
      ability: {
        trigger: 'PASSIVE',
        effectType: 'TAUNT',
        value: 1,
        description: 'Taunt shield.',
      },
    });

    expect(getAbilityTagInfo(pureShield)).toEqual({ label: 'SHIELD', tone: 'shield' });
    expect(getAbilityTagInfo(shieldWithAbility)).toEqual({ label: 'PASSIVE', tone: 'passive' });
  });

  it('returns null for basic attack cards without abilities and for unknown triggers', () => {
    const basicAttack = makeCard({ baseAtk: 3, ability: null });
    const zeroShieldCard = makeCard({ baseAtk: 2, shield: 0, ability: null });
    const negativeShieldCard = makeCard({ baseAtk: 2, shield: -2, ability: null });
    const unknownTriggerCard = makeCard({
      ability: {
        trigger: 'UNKNOWN_TRIGGER' as CardAbility['trigger'],
        effectType: 'BUFF_ATK',
        value: 1,
        description: 'Unexpected trigger.',
      },
    });

    expect(getAbilityTagInfo(basicAttack)).toBeNull();
    expect(getAbilityTagInfo(zeroShieldCard)).toBeNull();
    expect(getAbilityTagInfo(negativeShieldCard)).toBeNull();
    expect(getAbilityTagInfo(unknownTriggerCard)).toBeNull();
  });

  it('returns a valid tag or null for every card in CARD_CATALOG', () => {
    const validLabels = new Set(['1ST', '2ND', '3RD', 'ATK', 'HIT', 'PASSIVE', 'SHIELD']);
    const validTones = new Set<AbilityTagInfo['tone']>([
      'order',
      'atk',
      'hit',
      'passive',
      'shield',
    ]);

    for (const card of CARD_CATALOG) {
      const info = getAbilityTagInfo(card);
      if (card.ability === null && !isShieldCard(card)) {
        expect(info).toBeNull();
      } else {
        expect(info).not.toBeNull();
        expect(validLabels.has(info!.label)).toBe(true);
        expect(validTones.has(info!.tone)).toBe(true);
      }
    }
  });
});

describe('combatFeedback', () => {
  it('exposes the expected EMPTY_COMBAT_ANIMATION initial state', () => {
    expect(EMPTY_COMBAT_ANIMATION).toEqual({
      lungingActor: null,
      hitTarget: null,
      screenShake: false,
      floatingCallouts: [],
    });
  });

  it('computes ally lunge, enemy lunge, hit shake, and idle motion values', () => {
    expect(getSlotMotionAnimate(true, false, true)).toEqual({
      x: 34,
      scale: 1.05,
      rotate: 2,
    });

    expect(getSlotMotionAnimate(true, false, false)).toEqual({
      x: -34,
      scale: 1.05,
      rotate: -2,
    });

    expect(getSlotMotionAnimate(false, true, true)).toEqual({
      x: [0, -7, 7, -5, 4, 0],
      scale: [1, 0.96, 1],
      rotate: 0,
    });

    expect(getSlotMotionAnimate(false, true, false)).toEqual({
      x: [0, -7, 7, -5, 4, 0],
      scale: [1, 0.96, 1],
      rotate: 0,
    });

    expect(getSlotMotionAnimate(false, false, true)).toEqual({
      x: 0,
      scale: 1,
      rotate: 0,
    });

    expect(getSlotMotionAnimate(false, false, false)).toEqual({
      x: 0,
      scale: 1,
      rotate: 0,
    });
  });

  it('gives lunge precedence when both isLunging and isHit are true', () => {
    expect(getSlotMotionAnimate(true, true, true)).toEqual({
      x: 34,
      scale: 1.05,
      rotate: 2,
    });

    expect(getSlotMotionAnimate(true, true, false)).toEqual({
      x: -34,
      scale: 1.05,
      rotate: -2,
    });
  });

  it('returns the expected transition config for hit vs non-hit', () => {
    expect(getSlotMotionTransition(true)).toEqual({
      duration: 0.28,
      ease: 'easeOut',
    });

    expect(getSlotMotionTransition(false)).toEqual({
      type: 'spring',
      stiffness: 420,
      damping: 24,
    });
  });
});
