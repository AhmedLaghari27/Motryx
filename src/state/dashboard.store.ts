import { create } from 'zustand';
import * as model from '@/core/dashboard/model';
import { kvStorage } from '@/data/kvStorage';
import { clearDashboards, loadDashboards, saveDashboards } from '@/data/repositories/dashboardRepository';
import { newId } from '@/utils/id';
import { usePreferencesStore } from './preferences.store';

type DashboardStore = {
  status: 'loading' | 'ready' | 'error';
  state: model.DashboardState;
  /** Why the last change was refused (a limit, an empty name). Cleared by the next change that works. */
  notice: string | null;
  /** Set when the phone could not save. The change is still on screen, but may be lost on restart. */
  saveFailed: boolean;
  /** Loads saved layouts; the first time, from the old cockpit list in preferences. */
  hydrate: () => Promise<void>;
  clearNotice: () => void;

  // Sensors on the open page. Live Data's + button uses these.
  toggleSensor: (sensorId: string) => void;
  moveTile: (sensorId: string, step: -1 | 1) => void;
  moveTileToPage: (sensorId: string, pageId: string) => void;
  setTile: (sensorId: string, patch: Parameters<typeof model.setTile>[2]) => void;

  // Pages of the open layout
  setActivePage: (pageId: string) => void;
  addPage: () => void;
  renamePage: (pageId: string, name: string) => void;
  removePage: (pageId: string) => void;
  movePage: (pageId: string, step: -1 | 1) => void;

  // Saved layouts
  setActiveLayout: (layoutId: string) => void;
  addLayout: (name: string) => void;
  duplicateLayout: (layoutId: string) => void;
  renameLayout: (layoutId: string, name: string) => void;
  removeLayout: (layoutId: string) => void;

  /** Back to one empty layout, also on disk. Used when all data is erased. */
  reset: () => Promise<void>;
};

const makeId: model.IdMaker = (prefix) => newId(prefix);

export const useDashboardStore = create<DashboardStore>((set, get) => {
  let generation = 0;
  let writes: Promise<void> = Promise.resolve();
  const persist = (state: model.DashboardState) => {
    const mine = generation;
    writes = writes.then(() => saveDashboards(kvStorage, state)).then(
      () => { if (mine === generation) set({ saveFailed: false }); },
      (error) => {
        console.warn('Could not save dashboard layouts', error);
        if (mine === generation) set({ saveFailed: true });
      },
    );
  };

  /** Applies a change that cannot fail. */
  const apply = (change: (s: model.DashboardState) => model.DashboardState) => {
    if (get().status !== 'ready') return;
    const next = change(get().state);
    if (next === get().state) return;
    set({ state: next, notice: null });
    persist(next);
  };

  /** Applies a change that can be refused, and says why when it is. */
  const attempt = (change: (s: model.DashboardState) => model.Result) => {
    if (get().status !== 'ready') return;
    const result = change(get().state);
    if (!result.ok) {
      set({ notice: result.reason });
      return;
    }
    if (result.state === get().state) return;
    set({ state: result.state, notice: null });
    persist(result.state);
  };

  return {
    status: 'loading',
    state: model.initialState(makeId),
    notice: null,
    saveFailed: false,

    hydrate: async () => {
      const mine = ++generation;
      await writes;
      try {
        const { dashboard, wide } = usePreferencesStore.getState().prefs;
        const state = await loadDashboards(kvStorage, { dashboard, wide }, makeId);
        if (mine !== generation) return;
        set({ state, status: 'ready' });
        persist(state);
      } catch {
        if (mine === generation) set({ status: 'error' });
      }
    },
    clearNotice: () => set({ notice: null }),

    toggleSensor: (sensorId) => {
      if (model.hasSensor(get().state, sensorId)) apply((s) => model.removeTile(s, sensorId));
      else attempt((s) => model.addTile(s, sensorId));
    },
    moveTile: (sensorId, step) => apply((s) => model.moveTile(s, sensorId, step)),
    moveTileToPage: (sensorId, pageId) => attempt((s) => model.moveTileToPage(s, sensorId, pageId)),
    setTile: (sensorId, patch) => attempt((s) => model.setTile(s, sensorId, patch)),

    setActivePage: (pageId) => apply((s) => model.setActivePage(s, pageId)),
    addPage: () => attempt((s) => model.addPage(s, makeId)),
    renamePage: (pageId, name) => attempt((s) => model.renamePage(s, pageId, name)),
    removePage: (pageId) => attempt((s) => model.removePage(s, pageId)),
    movePage: (pageId, step) => apply((s) => model.movePage(s, pageId, step)),

    setActiveLayout: (layoutId) => apply((s) => model.setActiveLayout(s, layoutId)),
    addLayout: (name) => attempt((s) => model.addLayout(s, name, makeId)),
    duplicateLayout: (layoutId) => attempt((s) => model.duplicateLayout(s, layoutId, makeId)),
    renameLayout: (layoutId, name) => attempt((s) => model.renameLayout(s, layoutId, name)),
    removeLayout: (layoutId) => attempt((s) => model.removeLayout(s, layoutId)),

    reset: async () => {
      generation += 1;
      set({ state: model.initialState(makeId), notice: null, saveFailed: false, status: 'ready' });
      await writes;
      await clearDashboards(kvStorage);
    },
  };
});

/** The sensor ids on the open page, in order. What the cockpit shows, polls and records. */
export const selectActiveSensorIds = (s: { state: model.DashboardState }): string[] =>
  model.activePage(s.state).tiles.map((t) => t.sensorId);
