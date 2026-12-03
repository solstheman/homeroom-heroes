import React from 'react';
import { BattleState, EncounterDefinition } from '../models/types';
import { soundFx } from '../engine/audio';

interface TopHUDProps {
  battle: BattleState;
  encounter: EncounterDefinition;
  isMuted: boolean;
  onToggleMute: () => void;
  onOpenLog: () => void;
  onRestart: () => void;
}

export const TopHUD: React.FC<TopHUDProps> = ({
  battle,
  encounter,
  isMuted,
  onToggleMute,
  onOpenLog,
  onRestart,
}) => {
  const latestLog =
    battle.combatLog[battle.combatLog.length - 1] ||
    'Tap a kid to act, or tap an enemy to check intent...';

  const phaseLabel =
    battle.phase === 'PLAYER_TURN'
      ? 'YOUR TURN'
      : battle.phase === 'ENEMY_TURN'
      ? 'ENEMY TURN'
      : 'RESOLUTION';

  return (
    <header className="top-hud">
      <div className="hud-primary-row">
        <div className="hud-encounter-info">
          <span className="hud-stage-badge">Stage {encounter.stage}</span>
          <span className="hud-encounter-title">{encounter.name}</span>
        </div>

        <div className="hud-controls">
          <button
            className={`hud-btn ${!isMuted ? 'active' : ''}`}
            onClick={() => {
              onToggleMute();
            }}
            title={isMuted ? 'Sound Off (Tap to Unmute)' : 'Sound On'}
            aria-label="Toggle Sound"
          >
            {isMuted ? '🔇' : '🔊'}
          </button>

          <button
            className="hud-btn"
            onClick={() => {
              soundFx.playTap();
              onOpenLog();
            }}
            title="Combat Log"
            aria-label="Open Combat Log"
          >
            📜
          </button>

          <button
            className="hud-btn"
            onClick={() => {
              soundFx.playTap();
              if (window.confirm('Restart current encounter?')) {
                onRestart();
              }
            }}
            title="Restart Match"
            aria-label="Restart Match"
          >
            🔄
          </button>
        </div>
      </div>

      <div className="hud-status-row">
        <div className="hud-round-pill">
          <span>⚡</span>
          <span>ROUND {battle.round}</span>
        </div>

        <div className="hud-phase-indicator">
          <span className="phase-dot" />
          <span>{phaseLabel}</span>
        </div>
      </div>

      <div className="combat-log-ticker" onClick={onOpenLog} title="Click to view full combat log">
        {latestLog}
      </div>
    </header>
  );
};
