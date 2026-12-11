import React from 'react';
import { GameSettings } from '../engine/settings';
import { soundFx } from '../engine/audio';

interface SettingsPageProps {
  settings: GameSettings;
  onUpdateSettings: (patch: Partial<GameSettings>) => void;
  onClose: () => void;
}

export const SettingsPage: React.FC<SettingsPageProps> = ({
  settings,
  onUpdateSettings,
  onClose,
}) => {
  return (
    <div className="settings-screen">
      <header className="settings-header">
        <button
          type="button"
          className="settings-back-btn"
          onClick={() => {
            soundFx.playTap();
            onClose();
          }}
          aria-label="Back"
        >
          ← Back
        </button>
        <h1 className="settings-title">Settings</h1>
      </header>

      <main className="settings-body">
        <section className="settings-section" aria-labelledby="settings-gameplay-heading">
          <h2 id="settings-gameplay-heading" className="settings-section-title">
            Game Play
          </h2>

          <label className="settings-checkbox-row" htmlFor="setting-auto-end-turn">
            <input
              id="setting-auto-end-turn"
              type="checkbox"
              className="settings-checkbox-input"
              checked={settings.autoEndTurnAfterLastAction}
              onChange={(e) => {
                soundFx.playTap();
                onUpdateSettings({
                  autoEndTurnAfterLastAction: e.target.checked,
                });
              }}
            />
            <div className="settings-checkbox-text">
              <span className="settings-checkbox-label">
                End Turn after last action automatically
              </span>
              <span className="settings-checkbox-desc">
                Ends your turn immediately once your last living hero acts for the round.
              </span>
            </div>
          </label>
        </section>
      </main>
    </div>
  );
};
