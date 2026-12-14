import { activeLayout, activePage, initialState, LIMITS, newTile } from '@/core/dashboard/model';
import { selectActiveSensorIds, useDashboardStore } from '@/state/dashboard.store';
import { usePreferencesStore } from '@/state/preferences.store';
import { DEFAULT_PREFERENCES } from '@/data/repositories/preferencesRepository';
import { testId } from '../helpers/dashboard';

const mockMem = new Map<string, string>();
let mockFailWrites = false;
let mockFailReads = false;
jest.mock('@/data/kvStorage', () => ({
  kvStorage: {
    getItem: async (k: string) => { if (mockFailReads) throw new Error('read failed'); return mockMem.get(k) ?? null; },
    setItem: async (k: string, v: string) => {
      if (mockFailWrites) throw new Error('disk full');
      mockMem.set(k, v);
    },
    removeItem: async (k: string) => void mockMem.delete(k),
  },
}));

const KEY = 'motryx.dashboards.v1';
const saved = () => JSON.parse(mockMem.get(KEY) ?? 'null');
const settle = () => new Promise((r) => setTimeout(r, 0));
const ids = () => selectActiveSensorIds(useDashboardStore.getState());

beforeEach(() => {
  mockMem.clear();
  mockFailWrites = false;
  mockFailReads = false;
  useDashboardStore.setState({ status: 'loading', state: initialState(testId), notice: null, saveFailed: false });
  usePreferencesStore.setState({ prefs: DEFAULT_PREFERENCES });
});

describe('loading', () => {
  it('moves the old cockpit list into the first layout once, and saves it', async () => {
    usePreferencesStore.setState({
      prefs: { ...DEFAULT_PREFERENCES, dashboard: ['engine.rpm', 'temp.coolant'], wide: ['temp.coolant'] },
    });
    await useDashboardStore.getState().hydrate();
    await settle();
    expect(useDashboardStore.getState().status).toBe('ready');
    expect(ids()).toEqual(['engine.rpm', 'temp.coolant']);
    expect(activePage(useDashboardStore.getState().state).tiles[1]?.size).toBe('wide');
    expect(saved().layouts[0].pages[0].tiles).toHaveLength(2);

    // A later start reads what is saved, and the old list no longer matters.
    usePreferencesStore.setState({ prefs: { ...DEFAULT_PREFERENCES, dashboard: ['vehicle.speed'] } });
    await useDashboardStore.getState().hydrate();
    expect(ids()).toEqual(['engine.rpm', 'temp.coolant']);
  });

  it('starts empty with nothing saved and nothing old', async () => {
    await useDashboardStore.getState().hydrate();
    expect(ids()).toEqual([]);
    expect(useDashboardStore.getState().state.layouts).toHaveLength(1);
  });

  it('survives unreadable or invalid saved data with a fresh layout', async () => {
    mockMem.set(KEY, '{not json');
    await useDashboardStore.getState().hydrate();
    expect(useDashboardStore.getState().state.layouts).toHaveLength(1);
    mockMem.set(KEY, JSON.stringify({ version: 1, layouts: 'nope', activeLayoutId: 3 }));
    await useDashboardStore.getState().hydrate();
    expect(ids()).toEqual([]);
  });

  it('repairs saved data that parses but breaks the rules', async () => {
    const s = initialState(testId, [newTile('a'), newTile('a')]);
    mockMem.set(KEY, JSON.stringify({ ...s, activeLayoutId: 'gone' }));
    await useDashboardStore.getState().hydrate();
    expect(ids()).toEqual(['a']);
    expect(useDashboardStore.getState().state.activeLayoutId).toBe(s.layouts[0]!.id);
  });

  it('ignores edits until it has loaded, so nothing saved is overwritten', async () => {
    useDashboardStore.getState().toggleSensor('engine.rpm');
    expect(ids()).toEqual([]);
    expect(mockMem.size).toBe(0);
  });
});

describe('editing', () => {
  const ready = async () => {
    await useDashboardStore.getState().hydrate();
    await settle();
  };

  it('saves every change, and a restart brings it back', async () => {
    await ready();
    const s = useDashboardStore.getState();
    s.toggleSensor('engine.rpm');
    s.toggleSensor('temp.coolant');
    s.setTile('engine.rpm', { style: 'gauge', range: { min: 0, max: 7000 } });
    s.addPage();
    s.addLayout('Track');
    await settle();

    const before = useDashboardStore.getState().state;
    useDashboardStore.setState({ status: 'loading', state: initialState(testId) });
    await useDashboardStore.getState().hydrate();
    expect(useDashboardStore.getState().state).toEqual(before);
    expect(activeLayout(before).name).toBe('Track');
    expect(before.layouts[0]!.pages).toHaveLength(2);
    expect(before.layouts[0]!.pages[0]!.tiles[0]).toMatchObject({ style: 'gauge', range: { min: 0, max: 7000 } });
  });

  it('toggling adds then removes, and the open page is what is polled and recorded', async () => {
    await ready();
    useDashboardStore.getState().toggleSensor('engine.rpm');
    expect(ids()).toEqual(['engine.rpm']);
    useDashboardStore.getState().addPage();
    expect(ids()).toEqual([]);
    useDashboardStore.getState().setActivePage(useDashboardStore.getState().state.layouts[0]!.pages[0]!.id);
    useDashboardStore.getState().toggleSensor('engine.rpm');
    expect(ids()).toEqual([]);
  });

  it('says why when a limit refuses a change, and clears the message after the next good change', async () => {
    await ready();
    const s = useDashboardStore.getState();
    for (let i = 0; i < LIMITS.tilesPerPage; i += 1) s.toggleSensor(`s${i}`);
    s.toggleSensor('one.more');
    expect(useDashboardStore.getState().notice).toMatch(/up to 16 sensors/);
    expect(ids()).toHaveLength(LIMITS.tilesPerPage);
    s.toggleSensor('s0');
    expect(useDashboardStore.getState().notice).toBeNull();

    s.renameLayout(useDashboardStore.getState().state.activeLayoutId, '   ');
    expect(useDashboardStore.getState().notice).toMatch(/name/);
    s.clearNotice();
    expect(useDashboardStore.getState().notice).toBeNull();
  });

  it('keeps the change on screen and says so when it cannot be saved', async () => {
    await ready();
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    mockFailWrites = true;
    useDashboardStore.getState().toggleSensor('engine.rpm');
    await settle();
    expect(ids()).toEqual(['engine.rpm']);
    expect(useDashboardStore.getState().saveFailed).toBe(true);
    mockFailWrites = false;
    useDashboardStore.getState().toggleSensor('temp.coolant');
    await settle();
    expect(useDashboardStore.getState().saveFailed).toBe(false);
    warn.mockRestore();
  });

  it('reset clears the layouts and what is saved', async () => {
    await ready();
    useDashboardStore.getState().toggleSensor('engine.rpm');
    useDashboardStore.getState().addLayout('Track');
    await settle();
    await useDashboardStore.getState().reset();
    expect(useDashboardStore.getState().state.layouts).toHaveLength(1);
    expect(ids()).toEqual([]);
    expect(mockMem.has(KEY)).toBe(false);
  });
});

it('does not overwrite saved layouts on a transient read failure', async () => {
 const original = JSON.stringify(initialState(testId, [newTile('engine.rpm')]));
 mockMem.set(KEY, original);
 mockFailReads = true;
 await useDashboardStore.getState().hydrate();
 expect(useDashboardStore.getState().status).toBe('error');
 expect(mockMem.get(KEY)).toBe(original);
 mockFailReads = false;
 await useDashboardStore.getState().hydrate();
 expect(ids()).toEqual(['engine.rpm']);
 await settle();
});
it('reset waits for queued saves so erased layouts cannot return', async () => {
 await useDashboardStore.getState().hydrate();
 useDashboardStore.getState().toggleSensor('engine.rpm');
 useDashboardStore.getState().addLayout('Track');
 await useDashboardStore.getState().reset();
 await settle();
 expect(mockMem.has(KEY)).toBe(false);
});
