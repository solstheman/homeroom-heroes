import React from 'react';
import { motion } from 'framer-motion';
import { soundFx } from '../engine/audio';

interface VictoryDefeatModalProps {
  winner: 'PLAYER' | 'ENEMY';
  encounterName: string;
  isFinalStage: boolean;
  onAdvance: () => void;
  onRetryEncounter: () => void;
  onRestartRun: () => void;
}

export const VictoryDefeatModal: React.FC<VictoryDefeatModalProps> = ({
  winner,
  encounterName,
  isFinalStage,
  onAdvance,
  onRetryEncounter,
  onRestartRun,
}) => {
  const isVictory = winner === 'PLAYER';

  React.useEffect(() => {
    if (isVictory) {
      soundFx.playVictory();
    } else {
      soundFx.playKnockout();
    }
  }, [isVictory]);

  return (
    <div className="modal-overlay" role="dialog" aria-modal="true">
      <motion.div
        className="card-inspector-sheet"
        initial={{ scale: 0.9, opacity: 0, y: 16 }}
        animate={{ scale: 1, opacity: 1, y: 0 }}
        transition={{ type: 'spring', stiffness: 320, damping: 24 }}
        style={{
          borderTop: `5px solid ${isVictory ? '#10b981' : '#ef4444'}`,
          padding: '20px 16px',
        }}
      >
        <div className={`end-round-banner ${isVictory ? 'victory' : 'defeat'}`}>
          <div style={{ fontSize: '2.5rem' }}>{isVictory ? '🏆' : '💀'}</div>
          <div className="banner-title">
            {isVictory
              ? isFinalStage
                ? 'THE PRINCIPAL FALLS!'
                : 'VICTORY!'
              : 'DEFEATED!'}
          </div>
          <div className="banner-sub">
            {isVictory
              ? isFinalStage
                ? 'You defeated Principal Vance & The Administration!'
                : `You dismantled ${encounterName}! Booster Pack unlocked!`
              : 'All your squad members were knocked out before the final bell.'}
          </div>

          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: '8px',
              marginTop: '12px',
            }}
          >
            {isVictory ? (
              <button
                className="banner-action-btn"
                onClick={() => {
                  soundFx.playBell();
                  onAdvance();
                }}
              >
                {isFinalStage
                  ? '👑 View Victory Celebration'
                  : '🎒 Open Booster Pack'}
              </button>
            ) : (
              <>
                <button
                  className="banner-action-btn"
                  onClick={() => {
                    soundFx.playTap();
                    onRetryEncounter();
                  }}
                >
                  🔄 Retry {encounterName}
                </button>
                <button
                  className="banner-secondary-btn"
                  onClick={() => {
                    soundFx.playTap();
                    onRestartRun();
                  }}
                >
                  🔁 Restart Full Run (Stage 1)
                </button>
              </>
            )}
          </div>
        </div>
      </motion.div>
    </div>
  );
};
