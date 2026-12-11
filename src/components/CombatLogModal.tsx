import React from 'react';
import { soundFx } from '../engine/audio';

interface CombatLogModalProps {
  logs: string[];
  onClose: () => void;
}

export const CombatLogModal: React.FC<CombatLogModalProps> = ({ logs, onClose }) => {
  return (
    <div className="modal-overlay" onClick={onClose} role="dialog" aria-modal="true">
      <div
        className="card-inspector-sheet"
        onClick={(e) => e.stopPropagation()}
        style={{ maxHeight: '80vh', borderTop: '4px solid var(--gold-accent)' }}
      >
        <div className="inspector-header">
          <div className="inspector-title-group">
            <span style={{ fontSize: '1.2rem' }}>📜</span>
            <div>
              <div className="inspector-kid-name">Match Combat Log</div>
              <div className="inspector-kid-sub">Turn-by-turn combat resolution</div>
            </div>
          </div>

          <button
            className="inspector-close-btn"
            onClick={() => {
              soundFx.playTap();
              onClose();
            }}
            aria-label="Close Combat Log"
          >
            ✕
          </button>
        </div>

        <div className="inspector-body" style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
          {logs.slice().reverse().map((log, idx) => {
            const isKnockout = log.includes('KNOCKOUT') || log.includes('knocked out');
            const isVictory = log.includes('VICTORY');
            const isDefeat = log.includes('DEFEAT');
            const isRoundHeader = log.includes('Round') && log.includes('begins');

            const entryClass = isRoundHeader
              ? 'combat-log-entry is-round'
              : isVictory
                ? 'combat-log-entry is-victory'
                : isDefeat || isKnockout
                  ? 'combat-log-entry is-danger'
                  : 'combat-log-entry';

            return (
              <div key={idx} className={entryClass}>
                {log}
              </div>
            );
          })}

          <button
            className="banner-action-btn"
            style={{ marginTop: '10px' }}
            onClick={() => {
              soundFx.playTap();
              onClose();
            }}
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
