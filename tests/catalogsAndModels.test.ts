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
import { getAbilityTagInfo, AbilityTagInfo } from '../src/models/cardUi';
import { CardDefinition } from '../src/models/types';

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
  it('resolves every catalog entry by ID and throws on unknown IDs', () => {
    for (const card of CARD_CATALOG) {
      expect(getCardById(card.id)).toBe(card);
    }
    for (const hero of HERO_CATALOG) {
      expect(getKidById(hero.id)).toBe(hero);
    }
    for (const encounter of ENCOUNTER_CATALOG) {
      expect(getEncounterById(encounter.id)).toBe(encounter);
    }

    expect(() => getCardById('nonexistent_card')).toThrowError(
      "Card with id 'nonexistent_card' not found in catalog."
    );
    expect(() => getKidById('unknown_kid')).toThrowError(
      "Kid with id 'unknown_kid' not found in catalog."
    );
    expect(() => getEncounterById('encounter_99')).toThrowError(
      "Encounter with id 'encounter_99' not found in catalog."
    );
  });

  it('isShieldCard returns true only when shield is strictly greater than 0', () => {
    expect(isShieldCard(makeCard({ baseAtk: 0, shield: 1 }))).toBe(true);
    expect(isShieldCard(getCardById('lunch_tray_guard'))).toBe(true);
    expect(isShieldCard(makeCard({ shield: undefined }))).toBe(false);
    expect(isShieldCard(makeCard({ baseAtk: 0, shield: 0 }))).toBe(false);
    expect(isShieldCard(getCardById('strike_vanguard'))).toBe(false);
  });
});

describe('getAbilityTagInfo', () => {
  it('maps order, attack, hit, passive, shield, and basic cards to expected tags', () => {
    expect(
      getAbilityTagInfo(
        makeCard({
          ability: {
            trigger: 'ORDER_BONUS',
            orderCondition: 1,
            effectType: 'BUFF_ATK',
            value: 2,
            description: 'Act first.',
          },
        })
      )
    ).toEqual({ label: '1ST', tone: 'order' });

    expect(
      getAbilityTagInfo(
        makeCard({
          ability: {
            trigger: 'ORDER_BONUS',
            orderCondition: 2,
            effectType: 'BUFF_ATK',
            value: 2,
            description: 'Act second.',
          },
        })
      )
    ).toEqual({ label: '2ND', tone: 'order' });

    expect(
      getAbilityTagInfo(
        makeCard({
          ability: {
            trigger: 'ORDER_BONUS',
            orderCondition: 3,
            effectType: 'BUFF_ATK',
            value: 2,
            description: 'Act third.',
          },
        })
      )
    ).toEqual({ label: '3RD', tone: 'order' });

    expect(
      getAbilityTagInfo(
        makeCard({
          ability: {
            trigger: 'ON_ATTACK',
            effectType: 'EXECUTE_BONUS',
            value: 2,
            description: 'Execute.',
          },
        })
      )
    ).toEqual({ label: 'ATK', tone: 'atk' });

    expect(
      getAbilityTagInfo(
        makeCard({
          ability: {
            trigger: 'ON_HIT',
            effectType: 'REVENGE',
            value: 2,
            description: 'Revenge.',
          },
        })
      )
    ).toEqual({ label: 'HIT', tone: 'hit' });

    expect(
      getAbilityTagInfo(
        makeCard({
          ability: {
            trigger: 'PASSIVE',
            effectType: 'TAUNT',
            value: 1,
            description: 'Taunt.',
          },
        })
      )
    ).toEqual({ label: 'PASSIVE', tone: 'passive' });

    expect(getAbilityTagInfo(makeCard({ baseAtk: 0, shield: 3, ability: null }))).toEqual({
      label: 'SHIELD',
      tone: 'shield',
    });

    expect(getAbilityTagInfo(makeCard({ baseAtk: 3, ability: null }))).toBeNull();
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
