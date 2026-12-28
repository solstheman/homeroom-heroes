import { OverworldDirection } from '../models/types';

export const DPAD_INITIAL_REPEAT_DELAY_MS = 180;
export const DPAD_REPEAT_INTERVAL_MS = 115;

export interface DpadTimerAdapter {
  setTimeout: (fn: () => void, ms: number) => ReturnType<typeof setTimeout>;
  clearTimeout: (id: ReturnType<typeof setTimeout>) => void;
}

export interface DpadHoldOptions {
  initialDelayMs?: number;
  repeatIntervalMs?: number;
  timers?: DpadTimerAdapter;
}

export interface DpadHoldController {
  start: (direction: OverworldDirection) => void;
  stop: () => void;
  getActiveDirection: () => OverworldDirection | null;
}

const DEFAULT_TIMERS: DpadTimerAdapter = {
  setTimeout: (fn, ms) => globalThis.setTimeout(fn, ms),
  clearTimeout: (id) => globalThis.clearTimeout(id),
};

export function createDpadHoldController(
  onStep: (direction: OverworldDirection, isRepeat: boolean) => boolean | void,
  options: DpadHoldOptions = {}
): DpadHoldController {
  const initialDelayMs = options.initialDelayMs ?? DPAD_INITIAL_REPEAT_DELAY_MS;
  const repeatIntervalMs = options.repeatIntervalMs ?? DPAD_REPEAT_INTERVAL_MS;
  const timers = options.timers ?? DEFAULT_TIMERS;

  let activeDirection: OverworldDirection | null = null;
  let timerId: ReturnType<typeof setTimeout> | null = null;

  const clearPendingTimer = () => {
    if (timerId !== null) {
      timers.clearTimeout(timerId);
      timerId = null;
    }
  };

  const stop = () => {
    clearPendingTimer();
    activeDirection = null;
  };

  const scheduleNext = (direction: OverworldDirection, delayMs: number) => {
    clearPendingTimer();
    timerId = timers.setTimeout(() => {
      timerId = null;
      if (activeDirection !== direction) return;
      const shouldContinue = onStep(direction, true);
      if (shouldContinue === false || activeDirection !== direction) {
        stop();
        return;
      }
      scheduleNext(direction, repeatIntervalMs);
    }, delayMs);
  };

  const start = (direction: OverworldDirection) => {
    stop();
    activeDirection = direction;
    const shouldContinue = onStep(direction, false);
    if (shouldContinue === false || activeDirection !== direction) {
      stop();
      return;
    }
    scheduleNext(direction, initialDelayMs);
  };

  return {
    start,
    stop,
    getActiveDirection: () => activeDirection,
  };
}
