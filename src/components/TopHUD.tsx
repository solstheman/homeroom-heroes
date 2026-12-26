import React from 'react';
import { BattleState, EncounterDefinition } from '../models/types';
import { soundFx } from '../engine/audio';

interface TopHUDProps {
  battle: BattleState;
  encounter: EncounterDefinition;
  isMuted: boolean;
  onToggleMute: () => void;
  onOpenSettings: () => void;
  onOpenLog: () => void;
  onRestart: () => void;
  onReturnToOverworld?: () => void;
}

export const TopHUD: React.FC<TopHUDProps> = ({
  battle,
  encounter,
  isMuted,
  onToggleMute,
  onOpenSettings,
  onOpenLog,
  onRestart,
  onReturnToOverworld,
}) => {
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
          {encounter.stage === 4 && (
            <span className="hud-stage-badge">👑 BOSS</span>
          )}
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
              onOpenSettings();
            }}
            title="Settings"
            aria-label="Open Settings"
          >
            ⚙️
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

          {onReturnToOverworld && (
            <button
              className="hud-btn"
              onClick={() => {
                soundFx.playTap();
                if (window.confirm('Leave battle and return to campus?')) {
                  onReturnToOverworld();
                }
              }}
              title="Return to Campus"
              aria-label="Return to Campus"
            >
              🗺️
            </button>
          )}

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
    </header>
  );
};
