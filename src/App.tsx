import { useState, useEffect, useRef, useCallback } from 'react';
import { RunStateJSON, BattleSlot, BattleState } from './models/types';
import {
  CombatAnimationState,
  EMPTY_COMBAT_ANIMATION,
  FloatingCallout,
} from './models/combatFeedback';
import {
  createInitialRun,
  serializeRun,
  deserializeRun,
  enterBoosterDraft,
  completeDraftAndReturnToOverworld,
  retryCurrentEncounter,
  returnToOverworld,
  startEncounterByNodeId,
  updateOverworldState,
  setOverworldLeader,
  DraftPick,
} from './engine/runManager';
import {
  selectRoundCard,
  undoRoundCardSelection,
  confirmRoundCardSelections,
  executePlayerAction,
  canUndoPlayerAction,
  undoLastPlayerAction,
  shouldAutoEndPlayerTurn,
  beginEnemyTurn,
  executeSingleEnemyAction,
  finishEnemyTurn,
} from './engine/battleEngine';
import {
  GameSettings,
  loadSettings,
  saveSettings,
  updateSettings,
} from './engine/settings';
import {
  ENCOUNTER_CATALOG,
  OVERWORLD_MAP,
  getCardById,
  getOverworldNodeById,
  isShieldCard,
} from './data/catalogs';
import { soundFx } from './engine/audio';
import { TopHUD } from './components/TopHUD';
import { Arena } from './components/Arena';
import { CardPickScreen } from './components/CardPickScreen';
import { CardInspectorModal } from './components/CardInspectorModal';
import { CombatLogModal } from './components/CombatLogModal';
import { VictoryDefeatModal } from './components/VictoryDefeatModal';
import { PackDraftScreen } from './components/PackDraftScreen';
import { RunCompleteScreen } from './components/RunCompleteScreen';
import { TitleScreen } from './components/TitleScreen';
import { SettingsPage } from './components/SettingsPage';
import { OverworldScreen } from './components/OverworldScreen';

const STORAGE_KEY = 'homeroom_heroes_run_state_v7';

function hasRunProgress(run: RunStateJSON): boolean {
  if (
    run.isRunComplete ||
    run.isRunDefeated ||
    run.pendingBoosterPack !== null ||
    run.activeBattle !== null
  ) {
    return true;
  }
  if (run.overworld.defeatedNodeIds.length > 0) {
    return true;
  }
  return (
    run.overworld.playerPosition.x !== OVERWORLD_MAP.startPosition.x ||
    run.overworld.playerPosition.y !== OVERWORLD_MAP.startPosition.y
  );
}

function recoverInterruptedEnemyTurn(battle: BattleState): BattleState {
  if (battle.phase !== 'ENEMY_TURN' || battle.winner !== null) {
    return battle;
  }
  let working = battle;
  for (let i = 0; i < working.enemySlots.length; i++) {
    working = executeSingleEnemyAction(working, i);
    if (working.winner !== null) return working;
  }
  return finishEnemyTurn(working);
}

export default function App() {
  const [run, setRun] = useState<RunStateJSON>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = deserializeRun(saved);
        if (parsed.isRunComplete || parsed.pendingBoosterPack) {
          return parsed;
        }
        if (!parsed.activeBattle && parsed.overworld?.playerPosition) {
          return parsed;
        }
        if (
          parsed.activeBattle &&
          Array.isArray(parsed.activeBattle.roundHistory) &&
          Array.isArray(parsed.activeBattle.playerSlots?.[0]?.drawPile) &&
          Array.isArray(parsed.activeBattle.playerSlots?.[0]?.discardPile) &&
          typeof parsed.activeBattle.playerSlots?.[0]?.shieldTokens === 'number' &&
          typeof parsed.activeBattle.playerSlots?.[0]?.currentHp === 'number'
        ) {
          return {
            ...parsed,
            activeBattle: recoverInterruptedEnemyTurn(parsed.activeBattle),
          };
        }
      }
    } catch (e) {
      console.warn('Failed to restore run from storage:', e);
    }
    return createInitialRun();
  });

  const [selectedKidId, setSelectedKidId] = useState<string | null>(null);
  const [inspectedEnemyIndex, setInspectedEnemyIndex] = useState<number | null>(null);
  const [inspectedSlot, setInspectedSlot] = useState<BattleSlot | null>(null);
  const [showTitleScreen, setShowTitleScreen] = useState(true);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [settings, setSettings] = useState<GameSettings>(() => loadSettings());
  const [isLogOpen, setIsLogOpen] = useState(false);
  const [isMuted, setIsMuted] = useState(() => soundFx.getMuted());
  const [isAnimating, setIsAnimating] = useState(false);
  const [animationState, setAnimationState] = useState<CombatAnimationState>(
    EMPTY_COMBAT_ANIMATION
  );

  const settingsRef = useRef<GameSettings>(settings);
  const runVersionRef = useRef(0);
  const timersRef = useRef<number[]>([]);
  const calloutSeqRef = useRef(0);

  const scheduleTimeout = useCallback((fn: () => void, ms: number) => {
    const id = window.setTimeout(() => {
      timersRef.current = timersRef.current.filter((t) => t !== id);
      fn();
    }, ms);
    timersRef.current.push(id);
    return id;
  }, []);

  const waitMs = useCallback(
    (ms: number) =>
      new Promise<void>((resolve) => {
        scheduleTimeout(resolve, ms);
      }),
    [scheduleTimeout]
  );

  const clearCombatChoreography = useCallback(() => {
    runVersionRef.current += 1;
    for (const id of timersRef.current) {
      window.clearTimeout(id);
    }
    timersRef.current = [];
    setIsAnimating(false);
    setAnimationState(EMPTY_COMBAT_ANIMATION);
  }, []);

  useEffect(() => {
    return () => {
      for (const id of timersRef.current) {
        window.clearTimeout(id);
      }
    };
  }, []);

  const triggerEventsFeedback = useCallback(
    (prevEventCount: number, nextBattle: BattleState) => {
      const newEvents = (nextBattle.events || []).slice(prevEventCount);
      const spawnedCallouts: FloatingCallout[] = [];
      let hitTarget: CombatAnimationState['hitTarget'] = null;
      let shouldShake = false;
      let hasKnockout = false;
      let hasAttack = false;
      let hasPositiveBuff = false;

      for (const ev of newEvents) {
        const nextId = `callout_${++calloutSeqRef.current}`;

        if (
          ev.type === 'ATTACK' &&
          ev.targetSide &&
          ev.targetIndex !== undefined &&
          ev.amount !== undefined
        ) {
          hasAttack = true;
          hitTarget = { side: ev.targetSide, index: ev.targetIndex };
          const unblocked = ev.unblockedAmount ?? ev.amount;
          const shielded = ev.shieldAbsorbed ?? 0;
          if (unblocked >= 4) shouldShake = true;
          spawnedCallouts.push({
            id: nextId,
            side: ev.targetSide,
            index: ev.targetIndex,
            text:
              unblocked === 0 && shielded > 0
                ? '🔰 SHIELDED'
                : `-${unblocked} 💥`,
            tone: unblocked === 0 && shielded > 0 ? 'taunt' : 'damage',
          });
        } else if (
          ev.type === 'TAUNT_INTERCEPT' &&
          ev.actorSide &&
          ev.actorIndex !== undefined
        ) {
          spawnedCallouts.push({
            id: nextId,
            side: ev.actorSide,
            index: ev.actorIndex,
            text: 'TAUNT!',
            tone: 'taunt',
          });
        } else if (ev.type === 'BUFF' && ev.amount !== undefined) {
          if (ev.targetSide && ev.targetIndex !== undefined) {
            spawnedCallouts.push({
              id: nextId,
              side: ev.targetSide,
              index: ev.targetIndex,
              text: `${ev.amount > 0 ? `+${ev.amount}` : ev.amount} ATK`,
              tone: 'buff',
            });
          } else if (ev.actorSide && ev.actorIndex !== undefined && ev.amount > 0) {
            hasPositiveBuff = true;
            spawnedCallouts.push({
              id: nextId,
              side: ev.actorSide,
              index: ev.actorIndex,
              text: `+${ev.amount} ATK`,
              tone: 'buff',
            });
          }
        } else if (
          ev.type === 'SHIELD' &&
          ev.targetSide &&
          ev.targetIndex !== undefined &&
          ev.amount !== undefined
        ) {
          hasPositiveBuff = true;
          spawnedCallouts.push({
            id: nextId,
            side: ev.targetSide,
            index: ev.targetIndex,
            text: `+${ev.amount} 🔰`,
            tone: 'shield',
          });
        } else if (
          ev.type === 'PASSIVE_TRIGGER' &&
          ev.targetSide &&
          ev.targetIndex !== undefined &&
          ev.amount !== undefined
        ) {
          spawnedCallouts.push({
            id: nextId,
            side: ev.targetSide,
            index: ev.targetIndex,
            text: `-${ev.amount} COUNTER`,
            tone: 'counter',
          });
        } else if (
          ev.type === 'KNOCKOUT' &&
          ev.actorSide &&
          ev.actorIndex !== undefined
        ) {
          hasKnockout = true;
          shouldShake = true;
          spawnedCallouts.push({
            id: nextId,
            side: ev.actorSide,
            index: ev.actorIndex,
            text: 'K.O.!',
            tone: 'ko',
          });
        }
      }

      if (hasKnockout) {
        soundFx.playKnockout();
      } else if (hasAttack) {
        soundFx.playHit();
      }
      if (hasPositiveBuff) {
        soundFx.playBuff();
      }

      setAnimationState((prev) => ({
        ...prev,
        lungingActor: null,
        hitTarget,
        screenShake: shouldShake,
        floatingCallouts: [...prev.floatingCallouts, ...spawnedCallouts],
      }));

      scheduleTimeout(() => {
        setAnimationState((prev) => ({
          ...prev,
          hitTarget: null,
          screenShake: false,
        }));
      }, 280);

      if (spawnedCallouts.length > 0) {
        const spawnedIds = new Set(spawnedCallouts.map((c) => c.id));
        scheduleTimeout(() => {
          setAnimationState((prev) => ({
            ...prev,
            floatingCallouts: prev.floatingCallouts.filter(
              (c) => !spawnedIds.has(c.id)
            ),
          }));
        }, 620);
      }
    },
    [scheduleTimeout]
  );

  const battle: BattleState | null = run.activeBattle;
  const currentEncounter =
    ENCOUNTER_CATALOG[run.currentEncounterIndex] || ENCOUNTER_CATALOG[0];

  useEffect(() => {
    settingsRef.current = settings;
    saveSettings(settings);
  }, [settings]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, serializeRun(run));
    } catch (e) {
      console.error('Failed to persist run:', e);
    }
  }, [run]);

  const handleUpdateSettings = (patch: Partial<GameSettings>) => {
    setSettings((prev) => updateSettings(prev, patch));
  };

  const handleOpenSettings = () => {
    if (isAnimating) return;
    setSelectedKidId(null);
    setInspectedEnemyIndex(null);
    setIsSettingsOpen(true);
  };

  const runEnemyTurnSequence = async (
    sourceBattle: BattleState,
    version: number
  ) => {
    let workingBattle = beginEnemyTurn(sourceBattle);
    setRun((prev) => ({ ...prev, activeBattle: workingBattle }));

    for (let idx = 0; idx < workingBattle.enemySlots.length; idx++) {
      const enemy = workingBattle.enemySlots[idx];
      if (enemy.isKnockedOut || enemy.hasActed) continue;

      const enemyIsShield = isShieldCard(getCardById(enemy.cardId));

      await waitMs(140);
      if (runVersionRef.current !== version) return;

      if (!enemyIsShield) {
        setAnimationState((prev) => ({
          ...prev,
          lungingActor: { side: 'ENEMY', index: idx },
        }));
        soundFx.playAttack();

        await waitMs(140);
        if (runVersionRef.current !== version) return;
      }

      const prevCount = workingBattle.events?.length ?? 0;
      workingBattle = executeSingleEnemyAction(workingBattle, idx);
      setRun((prev) => ({ ...prev, activeBattle: workingBattle }));
      triggerEventsFeedback(prevCount, workingBattle);

      await waitMs(300);
      if (runVersionRef.current !== version) return;

      if (workingBattle.winner !== null) {
        setIsAnimating(false);
        return;
      }
    }

    await waitMs(120);
    if (runVersionRef.current !== version) return;

    const nextRoundBattle = finishEnemyTurn(workingBattle);
    setRun((prev) => ({ ...prev, activeBattle: nextRoundBattle }));
    setIsAnimating(false);
  };

  const handleClearSelections = () => {
    if (isAnimating) return;
    setSelectedKidId(null);
    setInspectedEnemyIndex(null);
  };

  const handleSelectPlayerKid = (kidId: string) => {
    if (isAnimating) return;
    setInspectedEnemyIndex(null);
    setSelectedKidId((prev) => (prev === kidId ? null : kidId));
  };

  const handleShieldAlly = async (targetPlayerIndex: number) => {
    if (!battle || isAnimating || battle.phase !== 'PLAYER_TURN' || battle.winner) return;
    if (selectedKidId === null) return;

    const actingSlot = battle.playerSlots.find((s) => s.kidId === selectedKidId);
    const targetAlly = battle.playerSlots[targetPlayerIndex];
    if (!actingSlot || !targetAlly || targetAlly.isKnockedOut) return;
    if (!isShieldCard(getCardById(actingSlot.cardId))) return;

    const capturedKidId = selectedKidId;
    const version = runVersionRef.current;

    setIsAnimating(true);
    setSelectedKidId(null);
    setInspectedEnemyIndex(null);

    const prevCount = battle.events?.length ?? 0;
    const nextBattle = executePlayerAction(battle, capturedKidId, targetPlayerIndex);
    setRun((prev) => ({
      ...prev,
      activeBattle: nextBattle,
    }));
    triggerEventsFeedback(prevCount, nextBattle);

    await waitMs(280);
    if (runVersionRef.current !== version) return;

    if (
      shouldAutoEndPlayerTurn(
        nextBattle,
        settingsRef.current.autoEndTurnAfterLastAction
      )
    ) {
      await waitMs(180);
      if (runVersionRef.current !== version) return;
      soundFx.playBell();
      await runEnemyTurnSequence(nextBattle, version);
      return;
    }

    setIsAnimating(false);
  };

  const handleEnemyClick = async (enemyIndex: number) => {
    if (!battle || isAnimating || battle.phase !== 'PLAYER_TURN' || battle.winner) return;
    const targetEnemy = battle.enemySlots[enemyIndex];
    if (!targetEnemy || targetEnemy.isKnockedOut) return;

    if (selectedKidId !== null) {
      const attackerIdx = battle.playerSlots.findIndex(
        (s) => s.kidId === selectedKidId
      );
      if (attackerIdx === -1) return;

      const selectedSlot = battle.playerSlots[attackerIdx];
      if (isShieldCard(getCardById(selectedSlot.cardId))) {
        soundFx.playTap();
        setSelectedKidId(null);
        setInspectedEnemyIndex(enemyIndex);
        return;
      }

      const capturedKidId = selectedKidId;
      const version = runVersionRef.current;

      setIsAnimating(true);
      setSelectedKidId(null);
      setInspectedEnemyIndex(null);
      setAnimationState((prev) => ({
        ...prev,
        lungingActor: { side: 'PLAYER', index: attackerIdx },
      }));
      soundFx.playAttack();

      await waitMs(130);
      if (runVersionRef.current !== version) return;

      const prevCount = battle.events?.length ?? 0;
      const nextBattle = executePlayerAction(battle, capturedKidId, enemyIndex);
      setRun((prev) => ({
        ...prev,
        activeBattle: nextBattle,
      }));
      triggerEventsFeedback(prevCount, nextBattle);

      await waitMs(250);
      if (runVersionRef.current !== version) return;

      if (
        shouldAutoEndPlayerTurn(
          nextBattle,
          settingsRef.current.autoEndTurnAfterLastAction
        )
      ) {
        await waitMs(180);
        if (runVersionRef.current !== version) return;
        soundFx.playBell();
        await runEnemyTurnSequence(nextBattle, version);
        return;
      }

      setIsAnimating(false);
      return;
    }

    soundFx.playTap();
    setInspectedEnemyIndex((prev) => (prev === enemyIndex ? null : enemyIndex));
  };

  const handleInspectCard = (slot: BattleSlot) => {
    if (isAnimating) return;
    setInspectedEnemyIndex(null);
    setInspectedSlot(slot);
  };

  const handleUndoPlayerAction = useCallback(() => {
    if (!battle || isAnimating || !canUndoPlayerAction(battle)) return;
    clearCombatChoreography();
    soundFx.playUndo();
    setSelectedKidId(null);
    setInspectedEnemyIndex(null);
    setInspectedSlot(null);
    const prevBattle = undoLastPlayerAction(battle);
    setRun((prev) => ({
      ...prev,
      activeBattle: prevBattle,
    }));
  }, [battle, isAnimating, clearCombatChoreography]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        showTitleScreen ||
        isSettingsOpen ||
        run.isRunComplete ||
        run.pendingBoosterPack ||
        inspectedSlot ||
        isLogOpen
      ) {
        return;
      }
      if (
        (e.metaKey || e.ctrlKey) &&
        !e.shiftKey &&
        e.key.toLowerCase() === 'z'
      ) {
        if (battle && !isAnimating && canUndoPlayerAction(battle)) {
          e.preventDefault();
          handleUndoPlayerAction();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    showTitleScreen,
    isSettingsOpen,
    run.isRunComplete,
    run.pendingBoosterPack,
    inspectedSlot,
    isLogOpen,
    battle,
    isAnimating,
    handleUndoPlayerAction,
  ]);

  const handleEndTurn = async () => {
    if (!battle || isAnimating || battle.phase !== 'PLAYER_TURN' || battle.winner) return;

    const version = runVersionRef.current;
    setIsAnimating(true);
    setSelectedKidId(null);
    setInspectedEnemyIndex(null);

    await runEnemyTurnSequence(battle, version);
  };

  const handleAdvanceFromBattle = () => {
    clearCombatChoreography();
    const nextRun = enterBoosterDraft(run);
    setSelectedKidId(null);
    setInspectedEnemyIndex(null);
    setRun(nextRun);
  };

  const handleCompleteDraft = (picks: DraftPick[]) => {
    clearCombatChoreography();
    const nextRun = completeDraftAndReturnToOverworld(run, picks);
    setSelectedKidId(null);
    setInspectedEnemyIndex(null);
    setRun(nextRun);
  };

  const handleStartOverworldEncounter = (nodeId: string) => {
    clearCombatChoreography();
    const battleRun = startEncounterByNodeId(run, nodeId);
    setSelectedKidId(null);
    setInspectedEnemyIndex(null);
    setRun(battleRun);
  };

  const handleReturnToOverworld = () => {
    clearCombatChoreography();
    const campusRun = returnToOverworld(run);
    setSelectedKidId(null);
    setInspectedEnemyIndex(null);
    setInspectedSlot(null);
    setIsLogOpen(false);
    setRun(campusRun);
  };

  const handleUpdateOverworld = (nextOverworld: RunStateJSON['overworld']) => {
    setRun((prev) => updateOverworldState(prev, nextOverworld));
  };

  const handleSelectOverworldLeader = (kidId: string) => {
    setRun((prev) => setOverworldLeader(prev, kidId));
  };

  const handleRetryEncounter = () => {
    clearCombatChoreography();
    const retriedRun = retryCurrentEncounter(run);
    setSelectedKidId(null);
    setInspectedEnemyIndex(null);
    setRun(retriedRun);
  };

  const handleRestart = (leaderKidId?: string) => {
    clearCombatChoreography();
    const freshRun = createInitialRun(leaderKidId ?? run.overworld.leaderKidId);
    setSelectedKidId(null);
    setInspectedEnemyIndex(null);
    setRun(freshRun);
  };

  const handleToggleMute = () => {
    const muted = soundFx.toggleMute();
    setIsMuted(muted);
  };

  const handleSelectRoundCard = (kidId: string, cardId: string) => {
    if (!battle || battle.phase !== 'CARD_PICK') return;
    const nextBattle = selectRoundCard(battle, kidId, cardId);
    setRun((prev) => ({ ...prev, activeBattle: nextBattle }));
  };

  const handleUndoRoundCard = (kidId: string) => {
    if (!battle || battle.phase !== 'CARD_PICK') return;
    const nextBattle = undoRoundCardSelection(battle, kidId);
    setRun((prev) => ({ ...prev, activeBattle: nextBattle }));
  };

  const handleConfirmRoundCards = () => {
    if (!battle || battle.phase !== 'CARD_PICK') return;
    const nextBattle = confirmRoundCardSelections(battle);
    setSelectedKidId(null);
    setInspectedEnemyIndex(null);
    setRun((prev) => ({ ...prev, activeBattle: nextBattle }));
  };

  if (isSettingsOpen) {
    return (
      <div className="device-viewport">
        <SettingsPage
          settings={settings}
          onUpdateSettings={handleUpdateSettings}
          onClose={() => setIsSettingsOpen(false)}
        />
      </div>
    );
  }

  if (showTitleScreen) {
    return (
      <div className="device-viewport">
        <TitleScreen
          run={run}
          hasSavedProgress={hasRunProgress(run)}
          isMuted={isMuted}
          onToggleMute={handleToggleMute}
          onOpenSettings={handleOpenSettings}
          onSelectLeader={handleSelectOverworldLeader}
          onContinueRun={(kidId) => {
            if (kidId) {
              handleSelectOverworldLeader(kidId);
            }
            setShowTitleScreen(false);
          }}
          onStartNewRun={(kidId) => {
            handleRestart(kidId);
            setShowTitleScreen(false);
          }}
        />
      </div>
    );
  }

  if (run.isRunComplete) {
    return (
      <div className="device-viewport">
        <RunCompleteScreen run={run} onStartNewRun={() => handleRestart()} />
      </div>
    );
  }

  if (run.pendingBoosterPack) {
    return (
      <div className="device-viewport">
        <PackDraftScreen
          squad={run.squad}
          boosterPackIds={run.pendingBoosterPack}
          rewardSourceName={currentEncounter.name}
          onCompleteDraft={handleCompleteDraft}
          onOpenSettings={handleOpenSettings}
        />
      </div>
    );
  }

  if (!battle) {
    return (
      <div className="device-viewport">
        <OverworldScreen
          run={run}
          isMuted={isMuted}
          onToggleMute={handleToggleMute}
          onOpenSettings={handleOpenSettings}
          onUpdateOverworld={handleUpdateOverworld}
          onStartEncounter={handleStartOverworldEncounter}
          onReturnToTitle={() => setShowTitleScreen(true)}
        />
      </div>
    );
  }

  const activeNode = run.overworld.activeEncounterNodeId
    ? getOverworldNodeById(run.overworld.activeEncounterNodeId)
    : null;
  const isBossBattle = activeNode
    ? activeNode.isBoss
    : run.currentEncounterIndex >= ENCOUNTER_CATALOG.length - 1;

  if (battle.phase === 'CARD_PICK' && !battle.winner) {
    return (
      <div className="device-viewport">
        <CardPickScreen
          battle={battle}
          encounter={currentEncounter}
          onSelectCard={handleSelectRoundCard}
          onUndoKid={handleUndoRoundCard}
          onStartRound={handleConfirmRoundCards}
          onOpenSettings={handleOpenSettings}
          onReturnToOverworld={handleReturnToOverworld}
        />
      </div>
    );
  }

  return (
    <div className="device-viewport">
      <TopHUD
        battle={battle}
        encounter={currentEncounter}
        isMuted={isMuted}
        onToggleMute={handleToggleMute}
        onOpenSettings={handleOpenSettings}
        onOpenLog={() => setIsLogOpen(true)}
        onRestart={handleRetryEncounter}
        onReturnToOverworld={handleReturnToOverworld}
      />

      <Arena
        battle={battle}
        selectedPlayerKidId={selectedKidId}
        inspectedEnemyIndex={inspectedEnemyIndex}
        isAnimating={isAnimating}
        animationState={animationState}
        onSelectPlayerKid={handleSelectPlayerKid}
        onShieldAlly={handleShieldAlly}
        onEnemyClick={handleEnemyClick}
        onInspectCard={handleInspectCard}
        onUndoAction={handleUndoPlayerAction}
        onEndTurn={handleEndTurn}
        onClearSelections={handleClearSelections}
      />

      {inspectedSlot && (
        <CardInspectorModal
          slot={inspectedSlot}
          battle={battle}
          onClose={() => setInspectedSlot(null)}
        />
      )}

      {isLogOpen && (
        <CombatLogModal
          logs={battle.combatLog}
          onClose={() => setIsLogOpen(false)}
        />
      )}

      {battle.winner && (
        <VictoryDefeatModal
          winner={battle.winner}
          encounterName={currentEncounter.name}
          isFinalStage={isBossBattle}
          onAdvance={handleAdvanceFromBattle}
          onRetryEncounter={handleRetryEncounter}
          onReturnToOverworld={handleReturnToOverworld}
          onRestartRun={() => handleRestart()}
        />
      )}
    </div>
  );
}
