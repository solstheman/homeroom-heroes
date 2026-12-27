import React, { useState } from 'react';
import { motion } from 'framer-motion';
import { RunStateJSON } from '../models/types';
import { ENCOUNTER_CATALOG, HERO_CATALOG, OVERWORLD_MAP } from '../data/catalogs';
import { normalizeOverworldLeaderId } from '../engine/overworldEngine';
import { soundFx } from '../engine/audio';
import { KidAvatar } from './KidAvatar';
import { OverworldPlayerSprite } from './OverworldSprites';

interface TitleScreenProps {
  run: RunStateJSON;
  hasSavedProgress: boolean;
  isMuted: boolean;
  onToggleMute: () => void;
  onOpenSettings: () => void;
  onSelectLeader?: (kidId: string) => void;
  onContinueRun: (leaderKidId?: string) => void;
  onStartNewRun: (leaderKidId?: string) => void;
}

function getSavedRunSummary(run: RunStateJSON): string {
  if (run.isRunComplete) {
    return 'Principal Defeated 🏆';
  }
  if (run.pendingBoosterPack) {
    return 'Booster Pack Ready 🎒';
  }
  if (run.activeBattle) {
    const enc = ENCOUNTER_CATALOG[run.currentEncounterIndex] || ENCOUNTER_CATALOG[0];
    const round = run.activeBattle.round ?? 1;
    return `${enc.name} • Round ${round}`;
  }
  const cleared = run.overworld?.defeatedNodeIds?.length ?? 0;
  return `${OVERWORLD_MAP.name} • ${cleared}/${OVERWORLD_MAP.nodes.length} Cleared`;
}

export const TitleScreen: React.FC<TitleScreenProps> = ({
  run,
  hasSavedProgress,
  isMuted,
  onToggleMute,
  onOpenSettings,
  onSelectLeader,
  onContinueRun,
  onStartNewRun,
}) => {
  const [selectedKidId, setSelectedKidId] = useState<string>(() =>
    normalizeOverworldLeaderId(run.overworld?.leaderKidId)
  );
  const featuredHero =
    HERO_CATALOG.find((h) => h.id === selectedKidId) || HERO_CATALOG[0];

  const handleSelectHero = (kidId: string, idx: number) => {
    setSelectedKidId(kidId);
    onSelectLeader?.(kidId);
    soundFx.playOrderSelect(((idx % 3) + 1) as 1 | 2 | 3);
  };

  return (
    <div className="title-screen">
      {/* Decorative notebook margin & locker glow */}
      <div className="title-bg-glow" aria-hidden="true" />

      {/* Top Strip */}
      <div className="title-top-bar">
        <span className="title-era-badge">🗺️ CAMPUS OVERWORLD CARD BATTLER</span>
        <div className="title-top-actions">
          <button
            type="button"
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
            type="button"
            className={`hud-btn ${!isMuted ? 'active' : ''}`}
            onClick={onToggleMute}
            title={isMuted ? 'Sound Off (Tap to Unmute)' : 'Sound On'}
            aria-label="Toggle Sound"
          >
            {isMuted ? '🔇' : '🔊'}
          </button>
        </div>
      </div>

      {/* Hero Logo Lockup */}
      <motion.div
        className="title-logo-block"
        initial={{ opacity: 0, y: -12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ type: 'spring', stiffness: 260, damping: 22 }}
      >
        <motion.div
          className="title-bell-emblem"
          animate={{ rotate: [-5, 5, -5], y: [0, -4, 0] }}
          transition={{ repeat: Infinity, duration: 3.2, ease: 'easeInOut' }}
        >
          🔔
        </motion.div>

        <h1 className="title-wordmark">
          <span className="title-word-top">HOMEROOM</span>
          <span className="title-word-bottom">HEROES</span>
        </h1>

        <p className="title-tagline">
          Draft 6-card decks, outsmart hall monitors, and dethrone the Principal.
        </p>
      </motion.div>

      {/* Interactive Squad Showcase */}
      <motion.section
        className="title-squad-panel"
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.08, duration: 0.3 }}
        aria-label="Meet the Squad"
      >
        <div className="title-section-label">CHOOSE OVERWORLD LEADER</div>
        <div className="title-hero-grid">
          {HERO_CATALOG.map((hero, idx) => {
            const isSelected = hero.id === featuredHero.id;
            return (
              <button
                key={hero.id}
                type="button"
                aria-pressed={isSelected}
                className={`title-hero-card ${isSelected ? 'is-selected' : ''}`}
                style={{ '--hero-accent': hero.color } as React.CSSProperties}
                onClick={() => handleSelectHero(hero.id, idx)}
              >
                {isSelected && (
                  <span className="title-leader-badge">🗺️ LEADER</span>
                )}
                <KidAvatar
                  kidId={hero.id}
                  name={hero.name}
                  color={hero.color}
                  className="kid-avatar title-hero-avatar"
                />
                <div className="title-hero-name">{hero.name}</div>
                <div className="title-hero-def">❤️ {hero.baseDef} HP</div>
              </button>
            );
          })}
        </div>

        <div className="title-hero-bio-box">
          <div className="title-hero-bio-head">
            <div className="title-leader-preview">
              <div className="title-leader-sprite-frame">
                <OverworldPlayerSprite
                  kidId={featuredHero.id}
                  facing="DOWN"
                  stepFrame={0}
                  className="title-leader-sprite"
                />
              </div>
              <strong style={{ color: featuredHero.color }}>
                {featuredHero.name}
              </strong>
            </div>
            <span className="title-hero-nickname">
              {featuredHero.nickname}
            </span>
          </div>
          <p className="title-hero-bio-text">{featuredHero.bio}</p>
        </div>
      </motion.section>

      {/* Compact Gauntlet Ladder */}
      <motion.div
        className="title-gauntlet-strip"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ delay: 0.14, duration: 0.3 }}
      >
        {ENCOUNTER_CATALOG.map((enc) => (
          <div
            key={enc.id}
            className={`title-stage-chip ${enc.stage === 4 ? 'is-boss' : ''}`}
          >
            <span className="title-stage-num">
              {enc.stage === 4 ? '👑' : `S${enc.stage}`}
            </span>
            <span className="title-stage-label">{enc.name}</span>
          </div>
        ))}
      </motion.div>

      {/* Primary CTA Footer */}
      <motion.div
        className="title-actions"
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.18, duration: 0.3 }}
      >
        {hasSavedProgress ? (
          <>
            <div className="title-saved-pill">
              <span className="title-saved-dot" />
              <span>{getSavedRunSummary(run)}</span>
            </div>
            <button
              type="button"
              className="draft-launch-btn variant-launch title-primary-btn"
              onClick={() => {
                soundFx.playBell();
                onContinueRun(featuredHero.id);
              }}
            >
              ▶ CONTINUE RUN
            </button>
            <button
              type="button"
              className="draft-launch-btn variant-skip title-secondary-btn"
              onClick={() => {
                soundFx.playBell();
                onStartNewRun(featuredHero.id);
              }}
            >
              🔔 NEW RUN
            </button>
          </>
        ) : (
          <button
            type="button"
            className="draft-launch-btn title-primary-btn"
            onClick={() => {
              soundFx.playBell();
              onStartNewRun(featuredHero.id);
            }}
          >
            🔔 RING THE BELL — PLAY
          </button>
        )}
      </motion.div>
    </div>
  );
};
