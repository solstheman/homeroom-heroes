import { describe, it, expect } from 'vitest';
import {
  DEFAULT_SETTINGS,
  SETTINGS_STORAGE_KEY,
  SettingsStorage,
  loadSettings,
  saveSettings,
  updateSettings,
} from '../src/engine/settings';

function createMemoryStorage(initial: Record<string, string> = {}): SettingsStorage {
  const map = new Map<string, string>(Object.entries(initial));
  return {
    getItem(key: string) {
      return map.has(key) ? map.get(key)! : null;
    },
    setItem(key: string, value: string) {
      map.set(key, value);
    },
  };
}

describe('Game Settings — Model & Persistence', () => {
  it('defaults autoEndTurnAfterLastAction to false when storage is empty', () => {
    expect(DEFAULT_SETTINGS.autoEndTurnAfterLastAction).toBe(false);

    const storage = createMemoryStorage();
    const loaded = loadSettings(storage);
    expect(loaded).toEqual({ autoEndTurnAfterLastAction: false });
  });

  it('saves and reloads autoEndTurnAfterLastAction when enabled', () => {
    const storage = createMemoryStorage();
    const enabled = updateSettings(DEFAULT_SETTINGS, {
      autoEndTurnAfterLastAction: true,
    });

    saveSettings(enabled, storage);

    const loaded = loadSettings(storage);
    expect(loaded).toEqual({ autoEndTurnAfterLastAction: true });
  });

  it('toggles autoEndTurnAfterLastAction back off without mutating previous settings', () => {
    const storage = createMemoryStorage();
    const enabled = updateSettings(DEFAULT_SETTINGS, {
      autoEndTurnAfterLastAction: true,
    });
    const disabled = updateSettings(enabled, {
      autoEndTurnAfterLastAction: false,
    });

    expect(enabled.autoEndTurnAfterLastAction).toBe(true);
    expect(disabled.autoEndTurnAfterLastAction).toBe(false);

    saveSettings(disabled, storage);
    expect(loadSettings(storage)).toEqual({ autoEndTurnAfterLastAction: false });
  });

  it('falls back to default settings when stored JSON is corrupt', () => {
    const storage = createMemoryStorage({
      [SETTINGS_STORAGE_KEY]: '{not valid json',
    });

    expect(loadSettings(storage)).toEqual(DEFAULT_SETTINGS);
  });

  it('sanitizes invalid field types and partial payloads back to defaults', () => {
    const invalidPayloads = [
      JSON.stringify({ autoEndTurnAfterLastAction: 'true' }),
      JSON.stringify({ autoEndTurnAfterLastAction: 1 }),
      JSON.stringify({}),
      JSON.stringify(null),
      JSON.stringify('invalid'),
    ];

    for (const payload of invalidPayloads) {
      const storage = createMemoryStorage({
        [SETTINGS_STORAGE_KEY]: payload,
      });
      expect(loadSettings(storage)).toEqual({ autoEndTurnAfterLastAction: false });
    }
  });

  it('handles unavailable or throwing storage gracefully', () => {
    expect(loadSettings(null)).toEqual(DEFAULT_SETTINGS);
    expect(() => saveSettings(DEFAULT_SETTINGS, null)).not.toThrow();

    const throwingStorage: SettingsStorage = {
      getItem() {
        throw new Error('storage blocked');
      },
      setItem() {
        throw new Error('quota exceeded');
      },
    };

    expect(loadSettings(throwingStorage)).toEqual(DEFAULT_SETTINGS);
    expect(() =>
      saveSettings({ autoEndTurnAfterLastAction: true }, throwingStorage)
    ).not.toThrow();
  });
});
