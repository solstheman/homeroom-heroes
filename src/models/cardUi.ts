import { CardDefinition } from './types';
import { isShieldCard } from '../data/catalogs';

export interface AbilityTagInfo {
  label: string;
  tone: 'order' | 'atk' | 'hit' | 'passive' | 'shield';
}

export function getAbilityTagInfo(card: CardDefinition): AbilityTagInfo | null {
  if (!card.ability) {
    if (isShieldCard(card)) {
      return { label: 'SHIELD', tone: 'shield' };
    }
    return null;
  }
  switch (card.ability.trigger) {
    case 'ORDER_BONUS': {
      const label =
        card.ability.orderCondition === 1
          ? '1ST'
          : card.ability.orderCondition === 2
          ? '2ND'
          : '3RD';
      return { label, tone: 'order' };
    }
    case 'ON_ATTACK':
      return { label: 'ATK', tone: 'atk' };
    case 'ON_HIT':
      return { label: 'HIT', tone: 'hit' };
    case 'PASSIVE':
      return { label: 'PASSIVE', tone: 'passive' };
    default:
      return null;
  }
}
