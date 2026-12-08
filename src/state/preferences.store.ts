import { create } from 'zustand';
import { kvStorage } from '@/data/kvStorage';
import {
  DEFAULT_PREFERENCES,
  clearPreferences,
  loadPreferences,
  savePreferences,
  type Preferences,
} from '@/data/repositories/preferencesRepository';
import { POLL_SPEEDS, type PollSpeed } from '@/core/obd/polling/pollConfig';
import { poller } from '@/core/telemetry/instances';
import { moveId, toggleId } from '@/utils/lists';
import type { UnitSystem } from '@/utils/units';

type PreferencesStore = {
  status: 'loading' | 'ready';
  prefs: Preferences;
  hydrate: () => Promise<void>;
  setUnitSystem: (system: UnitSystem) => void;
  toggleFavorite: (sensorId: string) => void;
  /** Adds or removes a sensor on the cockpit dashboard. */
  toggleDashboard: (sensorId: string) => void;
  /** Moves a cockpit sensor one step earlier (-1) or later (1). */
  moveDashboard: (sensorId: string, step: -1 | 1) => void;
  toggleWide: (sensorId: string) => void;
  setLastAdapter: (adapter: Preferences['lastAdapter']) => void;
  setPollSpeed: (speed: PollSpeed) => void;
  /** Back to defaults, also on disk. Used when all data is erased. */
  reset: () => Promise<void>;
};

export const usePreferencesStore = create<PreferencesStore>((set, get) => {
  const update = (change: Partial<Omit<Preferences, 'version'>>) => {
    const next = { ...get().prefs, ...change };
    set({ prefs: next });
    savePreferences(kvStorage, next).catch((error) => console.warn('Could not save preferences', error));
  };

  return {
    status: 'loading',
    prefs: DEFAULT_PREFERENCES,
    hydrate: async () => {
      const prefs = await loadPreferences(kvStorage);
      poller.setIntervals(POLL_SPEEDS[prefs.pollSpeed]);
      set({ prefs, status: 'ready' });
    },
    setUnitSystem: (unitSystem) => update({ unitSystem }),
    toggleFavorite: (id) => update({ favorites: toggleId(get().prefs.favorites, id) }),
    toggleDashboard: (id) => update({ dashboard: toggleId(get().prefs.dashboard, id) }),
    moveDashboard: (id, step) => update({ dashboard: moveId(get().prefs.dashboard, id, step) }),
    toggleWide: (id) => update({ wide: toggleId(get().prefs.wide, id) }),
    setLastAdapter: (lastAdapter) => update({ lastAdapter }),
    setPollSpeed: (pollSpeed) => {
      poller.setIntervals(POLL_SPEEDS[pollSpeed]);
      update({ pollSpeed });
    },
    reset: async () => {
      poller.setIntervals(POLL_SPEEDS.normal);
      set({ prefs: DEFAULT_PREFERENCES });
      await clearPreferences(kvStorage);
    },
  };
});
