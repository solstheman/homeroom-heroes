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

            return (
              <div
                key={idx}
                style={{
                  fontSize: '0.78rem',
                  padding: '6px 10px',
                  borderRadius: '6px',
                  background: isRoundHeader
                    ? 'rgba(245, 158, 11, 0.12)'
                    : isVictory
                    ? 'rgba(16, 185, 129, 0.15)'
                    : isDefeat || isKnockout
                    ? 'rgba(239, 68, 68, 0.15)'
                    : 'rgba(0, 0, 0, 0.25)',
                  borderLeft: isRoundHeader
                    ? '3px solid var(--gold-accent)'
                    : isVictory
                    ? '3px solid #10b981'
                    : isDefeat || isKnockout
                    ? '3px solid #ef4444'
                    : '1px solid rgba(255, 255, 255, 0.05)',
                  color: isRoundHeader
                    ? 'var(--gold-accent)'
                    : isVictory
                    ? '#34d399'
                    : isDefeat || isKnockout
                    ? '#f87171'
                    : '#e2e8f0',
                  lineHeight: '1.35',
                  fontFamily: isRoundHeader ? 'var(--font-display)' : 'var(--font-body)',
                }}
              >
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
