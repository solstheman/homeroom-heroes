export interface SlotRef {
  side: 'PLAYER' | 'ENEMY';
  index: number;
}

export type CalloutTone = 'damage' | 'buff' | 'shield' | 'taunt' | 'ko' | 'counter';

export interface FloatingCallout {
  id: string;
  side: 'PLAYER' | 'ENEMY';
  index: number;
  text: string;
  tone: CalloutTone;
}

export interface CombatAnimationState {
  lungingActor: SlotRef | null;
  hitTarget: SlotRef | null;
  screenShake: boolean;
  floatingCallouts: FloatingCallout[];
}

export const EMPTY_COMBAT_ANIMATION: CombatAnimationState = {
  lungingActor: null,
  hitTarget: null,
  screenShake: false,
  floatingCallouts: [],
};

/**
 * Shared Framer Motion animation props for attacking lunges and defender hit shakes.
 */
export function getSlotMotionAnimate(
  isLunging: boolean,
  isHit: boolean,
  isAlly: boolean
) {
  if (isLunging) {
    return {
      x: isAlly ? 34 : -34,
      scale: 1.05,
      rotate: isAlly ? 2 : -2,
    };
  }

  if (isHit) {
    return {
      x: [0, -7, 7, -5, 4, 0],
      scale: [1, 0.96, 1],
      rotate: 0,
    };
  }

  return {
    x: 0,
    scale: 1,
    rotate: 0,
  };
}

export function getSlotMotionTransition(isHit: boolean) {
  if (isHit) {
    return { duration: 0.28, ease: 'easeOut' as const };
  }
  return { type: 'spring' as const, stiffness: 420, damping: 24 };
}
