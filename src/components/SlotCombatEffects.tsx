import React from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { FloatingCallout } from '../models/combatFeedback';

interface SlotCombatEffectsProps {
  isHit: boolean;
  isKnockedOut: boolean;
  callouts: FloatingCallout[];
}

/**
 * Shared Framer Motion overlay for hit flashes, floating damage/buff callouts, and KO stamp slams.
 */
export const SlotCombatEffects: React.FC<SlotCombatEffectsProps> = ({
  isHit,
  isKnockedOut,
  callouts,
}) => {
  return (
    <>
      <AnimatePresence>
        {isHit && (
          <motion.div
            key="hit-flash"
            className="hit-flash-overlay"
            initial={{ opacity: 0.78 }}
            animate={{ opacity: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.3, ease: 'easeOut' }}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {isKnockedOut && (
          <div className="ko-stamp-wrapper" aria-hidden="true">
            <motion.div
              key="ko-stamp"
              className="ko-stamp"
              initial={{ scale: 2.2, opacity: 0, rotate: -26 }}
              animate={{ scale: 1, opacity: 1, rotate: -12 }}
              exit={{ opacity: 0 }}
              transition={{ type: 'spring', stiffness: 360, damping: 18 }}
            >
              KO
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      <div className="floating-callout-anchor" aria-hidden="true">
        <AnimatePresence>
          {callouts.map((c, idx) => (
            <motion.div
              key={c.id}
              className={`floating-callout tone-${c.tone}`}
              initial={{ opacity: 0, y: 8 + idx * 14, scale: 0.7 }}
              animate={{ opacity: 1, y: -22 - idx * 16, scale: 1.06 }}
              exit={{ opacity: 0, y: -38 - idx * 16, scale: 0.85 }}
              transition={{ duration: 0.55, ease: 'easeOut' }}
            >
              {c.text}
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </>
  );
};
