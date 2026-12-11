export interface GameSettings {
  autoEndTurnAfterLastAction: boolean;
}

export interface SettingsStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export const SETTINGS_STORAGE_KEY = 'homeroom_heroes_settings_v1';

export const DEFAULT_SETTINGS: GameSettings = {
  autoEndTurnAfterLastAction: false,
};

export function sanitizeSettings(raw: unknown): GameSettings {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_SETTINGS };
  }

  const record = raw as Record<string, unknown>;
  return {
    autoEndTurnAfterLastAction:
      typeof record.autoEndTurnAfterLastAction === 'boolean'
        ? record.autoEndTurnAfterLastAction
        : DEFAULT_SETTINGS.autoEndTurnAfterLastAction,
  };
}

function getDefaultStorage(): SettingsStorage | null {
  if (typeof globalThis !== 'undefined' && 'localStorage' in globalThis) {
    try {
      return globalThis.localStorage;
    } catch {
      return null;
    }
  }
  return null;
}

export function loadSettings(
  storage: SettingsStorage | null = getDefaultStorage()
): GameSettings {
  if (!storage) {
    return { ...DEFAULT_SETTINGS };
  }

  try {
    const raw = storage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) {
      return { ...DEFAULT_SETTINGS };
    }
    const parsed: unknown = JSON.parse(raw);
    return sanitizeSettings(parsed);
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(
  settings: GameSettings,
  storage: SettingsStorage | null = getDefaultStorage()
): void {
  if (!storage) {
    return;
  }

  try {
    storage.setItem(
      SETTINGS_STORAGE_KEY,
      JSON.stringify(sanitizeSettings(settings))
    );
  } catch {
    return;
  }
}

export function updateSettings(
  current: GameSettings,
  patch: Partial<GameSettings>
): GameSettings {
  return sanitizeSettings({
    ...current,
    ...patch,
  });
}
