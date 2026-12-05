import cardsData from './cards.json';
import heroesData from './heroes.json';
import encountersData from './encounters.json';
import { CardDefinition, KidDefinition, EncounterDefinition } from '../models/types';

export const CARD_CATALOG: CardDefinition[] = cardsData as CardDefinition[];
export const HERO_CATALOG: KidDefinition[] = heroesData as KidDefinition[];
export const ENCOUNTER_CATALOG: EncounterDefinition[] = encountersData as EncounterDefinition[];

const cardMap = new Map<string, CardDefinition>(CARD_CATALOG.map((c) => [c.id, c]));
const heroMap = new Map<string, KidDefinition>(HERO_CATALOG.map((h) => [h.id, h]));
const encounterMap = new Map<string, EncounterDefinition>(ENCOUNTER_CATALOG.map((e) => [e.id, e]));

export function getCardById(id: string): CardDefinition {
  const card = cardMap.get(id);
  if (!card) {
    throw new Error(`Card with id '${id}' not found in catalog.`);
  }
  return card;
}

export function getKidById(id: string): KidDefinition {
  const hero = heroMap.get(id);
  if (!hero) {
    throw new Error(`Kid with id '${id}' not found in catalog.`);
  }
  return hero;
}

export function isShieldCard(card: CardDefinition): boolean {
  return (card.shield ?? 0) > 0;
}

export function getEncounterById(id: string): EncounterDefinition {
  const encounter = encounterMap.get(id);
  if (!encounter) {
    throw new Error(`Encounter with id '${id}' not found in catalog.`);
  }
  return encounter;
}
