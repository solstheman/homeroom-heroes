import React, { useEffect } from 'react';
import { motion } from 'framer-motion';
import { RunStateJSON } from '../models/types';
import { ENCOUNTER_CATALOG, HERO_CATALOG, getCardById } from '../data/catalogs';
import { soundFx } from '../engine/audio';

interface RunCompleteScreenProps {
  run: RunStateJSON;
  onStartNewRun: () => void;
}

export const RunCompleteScreen: React.FC<RunCompleteScreenProps> = ({
  run,
  onStartNewRun,
}) => {
  useEffect(() => {
    soundFx.playVictory();
  }, []);

  return (
    <div className="victory-celebration-screen">
      <motion.div
        className="celebration-trophy-card"
        initial={{ scale: 0.85, opacity: 0, y: 18 }}
        animate={{ scale: 1, opacity: 1, y: 0 }}
        transition={{ type: 'spring', stiffness: 280, damping: 20 }}
      >
        <motion.div
          className="celebration-crown"
          animate={{ y: [0, -6, 0], rotate: [-3, 3, -3] }}
          transition={{ repeat: Infinity, duration: 2.6, ease: 'easeInOut' }}
        >
          🏆
        </motion.div>

        <span className="hud-stage-badge">ALL 4 STAGES CLEARED</span>
        <h1 className="celebration-title">HOMEROOM LEGENDS!</h1>
        <p className="celebration-sub">
          You outsmarted Principal Vance &amp; The Administration. Summer recess
          starts early!
        </p>

        {/* Cleared Gauntlet Stages */}
        <div className="celebration-gauntlet-list">
          {ENCOUNTER_CATALOG.map((enc) => (
            <div key={enc.id} className="gauntlet-clear-row">
              <span className="gauntlet-stage-num">Stage {enc.stage}</span>
              <span className="gauntlet-stage-name">{enc.name}</span>
              <span className="gauntlet-cleared-check">✓ CLEARED</span>
            </div>
          ))}
        </div>

        {/* Winning Squad Summary */}
        <div className="celebration-squad-summary">
          <div className="celebration-section-label">Championship Squad</div>
          {run.squad.map((member) => {
            const hero = HERO_CATALOG.find((h) => h.id === member.kidId);
            const intrinsicDef = hero?.baseDef ?? member.baseDef ?? 8;
            const deckNames = member.deck
              .map((id) => getCardById(id).name)
              .join(' • ');
            return (
              <div key={member.kidId} className="celebration-kid-row">
                <div
                  className="kid-avatar"
                  style={{ backgroundColor: hero?.color || '#3b82f6' }}
                >
                  {member.name.charAt(0)}
                </div>
                <div className="celebration-kid-info">
                  <div className="celebration-kid-name">
                    {member.name} (🛡️ {intrinsicDef} DEF)
                  </div>
                  <div className="celebration-kid-card">{deckNames}</div>
                </div>
              </div>
            );
          })}
        </div>

        <button
          className="draft-launch-btn"
          onClick={() => {
            soundFx.playBell();
            onStartNewRun();
          }}
        >
          🔔 START NEW RUN
        </button>
      </motion.div>
    </div>
  );
};
