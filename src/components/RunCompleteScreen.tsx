import React, { useEffect } from 'react';
import { motion } from 'framer-motion';
import { RunStateJSON } from '../models/types';
import {
  ENCOUNTER_CATALOG,
  HERO_CATALOG,
  OVERWORLD_MAP,
  getCardById,
} from '../data/catalogs';
import { soundFx } from '../engine/audio';
import { KidAvatar } from './KidAvatar';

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

  const clearedIds = new Set(run.overworld?.defeatedNodeIds ?? []);
  const clearCounts = run.overworld?.clearCounts ?? {};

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

        <span className="hud-stage-badge">CAMPUS CONQUERED</span>
        <h1 className="celebration-title">HOMEROOM LEGENDS!</h1>
        <p className="celebration-sub">
          You outsmarted Principal Vance &amp; The Administration. Summer recess
          starts early!
        </p>

        <div className="celebration-gauntlet-list">
          {OVERWORLD_MAP.nodes.map((node) => {
            const enc =
              ENCOUNTER_CATALOG.find((e) => e.id === node.encounterId) ||
              ENCOUNTER_CATALOG[0];
            const isCleared = clearedIds.has(node.id);
            const count = clearCounts[node.id] ?? 0;
            return (
              <div key={node.id} className="gauntlet-clear-row">
                <span className="gauntlet-stage-num">
                  {node.icon} {node.label}
                </span>
                <span className="gauntlet-stage-name">{enc.name}</span>
                <span className="gauntlet-cleared-check">
                  {isCleared
                    ? count > 1
                      ? `✓ ×${count}`
                      : '✓ CLEARED'
                    : '—'}
                </span>
              </div>
            );
          })}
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
                <KidAvatar
                  kidId={member.kidId}
                  name={member.name}
                  color={hero?.color || '#3b82f6'}
                />
                <div className="celebration-kid-info">
                  <div className="celebration-kid-name">
                    {member.name} (❤️ {intrinsicDef} DEF)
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
