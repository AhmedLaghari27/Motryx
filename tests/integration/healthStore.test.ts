import type { MaintenanceInput } from '@/core/health/maintenance';
import type { DiagnosticReport } from '@/core/obd/diagnostics/session';
import type { SqlDatabase } from '@/data/database/types';
import { DEFAULT_PREFERENCES } from '@/data/repositories/preferencesRepository';
import { appendSamples, createSession, finishSession } from '@/data/repositories/sessionRepository';
import { useConnectionStore } from '@/state/connection.store';
import { useHealthStore } from '@/state/health.store';
import { usePreferencesStore } from '@/state/preferences.store';
import { useVehicleStore } from '@/state/vehicle.store';
import { createMigratedDb } from '../helpers/sqlDb';

let mockDb: SqlDatabase;
jest.mock('@/data/database/database', () => ({ getDatabase: async () => mockDb }));
jest.mock('@/data/kvStorage', () => ({
  kvStorage: { getItem: async () => null, setItem: async () => undefined, removeItem: async () => undefined },
}));

const report = (codes: string[] = ['P0301'], over: Partial<DiagnosticReport> = {}): DiagnosticReport => ({
  readiness: { status: 'no-answer' },
  stored: { status: 'ok', value: codes.map((code) => ({ code, ecu: '7E8' })) },
  pending: { status: 'ok', value: [] },
  permanent: { status: 'no-answer' },
  freeze: { status: 'ok', value: null },
  ...over,
});

const vehicle = { id: 'v1', nickname: 'Corolla', make: null, model: null, year: null, createdAt: 1, updatedAt: 1 };
const form = (over: Partial<MaintenanceInput> = {}): MaintenanceInput => ({
  kind: 'oil',
  title: '  Oil   change ',
  doneOn: '2026-01-10',
  odometerKm: 80000,
  notes: ' synthetic ',
  nextDueOn: '2026-07-10',
  nextDueKm: 90000,
  ...over,
});
const state = () => useHealthStore.getState();

beforeEach(async () => {
  mockDb = await createMigratedDb();
  useHealthStore.getState().clear();
  useHealthStore.setState({ includeSimulated: false });
  usePreferencesStore.setState({ prefs: DEFAULT_PREFERENCES });
  useVehicleStore.setState({ vehicles: [vehicle], activeId: 'v1', status: 'ready' });
  useConnectionStore.setState({ target: { id: 'a', name: 'OBDII', kind: 'classic', simulated: false } } as never);
  jest.spyOn(console, 'warn').mockImplementation(() => undefined);
});
afterEach(() => jest.restoreAllMocks());

describe('keeping code readings', () => {
  it('saves a reading for the active vehicle and says so', async () => {
    await state().load('v1');
    await state().recordRead(report(['P0301', 'P0420']), 5000);
    expect(state().codeSave).toBe('saved');
    expect(state().reads).toHaveLength(1);
    expect(state().reads[0]).toMatchObject({ vehicleId: 'v1', vehicleName: 'Corolla', readAt: 5000, simulated: false });
    expect(state().reads[0]?.findings.map((f) => f.code)).toEqual(['P0301', 'P0420']);
    expect(state().reads[0]?.answered).toEqual({ stored: true, pending: true, permanent: false });
  });

  it('saves nothing, and says why, when history is off', async () => {
    usePreferencesStore.setState({ prefs: { ...DEFAULT_PREFERENCES, keepCodeHistory: false } });
    await state().recordRead(report(), 5000);
    expect(state().codeSave).toBe('off');
    expect((await mockDb.first<{ n: number }>('SELECT COUNT(*) AS n FROM diagnostic_reads'))?.n).toBe(0);
  });

  it('saves nothing, and says why, when there is no vehicle to attach it to', async () => {
    useVehicleStore.setState({ vehicles: [], activeId: null });
    await state().recordRead(report(), 5000);
    expect(state().codeSave).toBe('no-vehicle');
    expect((await mockDb.first<{ n: number }>('SELECT COUNT(*) AS n FROM diagnostic_reads'))?.n).toBe(0);
  });

  it('marks readings from the simulator, and hides them unless asked', async () => {
    useConnectionStore.setState({ target: { id: 'sim', name: 'Sim', kind: 'ble', simulated: true } } as never);
    await state().load('v1');
    await state().recordRead(report(), 5000);
    expect(state().reads).toEqual([]);
    await state().setIncludeSimulated(true);
    expect(state().reads).toHaveLength(1);
    expect(state().reads[0]?.simulated).toBe(true);
  });

  it('reports a failed save instead of pretending it worked', async () => {
    mockDb = { ...mockDb, transaction: async () => Promise.reject(new Error('disk full')) } as SqlDatabase;
    await state().recordRead(report(), 5000);
    expect(state().codeSave).toBe('failed');
  });

  it('keeps a list the car did not answer as not answered', async () => {
    await state().load('v1');
    await state().recordRead(report([], { stored: { status: 'no-answer' } }), 5000);
    expect(state().reads[0]?.answered.stored).toBe(false);
    expect(state().reads[0]?.findings).toEqual([]);
  });

  it('deletes the history of the open vehicle only', async () => {
    await state().load('v1');
    await state().recordRead(report(), 5000);
    expect(await state().clearCodeHistory()).toBe(true);
    expect(state().reads).toEqual([]);
  });
});

describe('maintenance records', () => {
  it('cleans and saves a record, then lists it', async () => {
    await state().load('v1');
    expect(await state().saveRecord(form())).toEqual({ ok: true });
    expect(state().records).toHaveLength(1);
    expect(state().records[0]).toMatchObject({ title: 'Oil change', notes: 'synthetic', vehicleId: 'v1', nextDueKm: 90000 });
  });

  it('refuses an invalid entry without saving it', async () => {
    await state().load('v1');
    expect(await state().saveRecord(form({ doneOn: '2026-02-31' }))).toEqual({ ok: false, message: 'Check the highlighted fields.' });
    expect(state().records).toEqual([]);
  });

  it('edits in place, keeping when it was first entered', async () => {
    await state().load('v1');
    await state().saveRecord(form());
    const [first] = state().records;
    await state().saveRecord(form({ title: 'Oil and filter', nextDueOn: '' }), first);
    expect(state().records).toHaveLength(1);
    expect(state().records[0]).toMatchObject({ id: first?.id, title: 'Oil and filter', nextDueOn: null, createdAt: first?.createdAt });
  });

  it('deletes a record', async () => {
    await state().load('v1');
    await state().saveRecord(form());
    expect(await state().removeRecord(state().records[0]!.id)).toBe(true);
    expect(state().records).toEqual([]);
  });

  it('needs a vehicle', async () => {
    expect(await state().saveRecord(form())).toEqual({ ok: false, message: 'Choose a vehicle first.' });
  });
});

describe('loading', () => {
  it('reads sensor history from recorded sessions of the vehicle', async () => {
    await createSession(mockDb, { id: 's1', vehicleId: 'v1', vehicleName: 'Corolla', adapterName: null, simulated: false, startedAt: 1 });
    await appendSamples(mockDb, 's1', [{ sensorId: 'temp.coolant', t: 0, value: 90 }]);
    await finishSession(mockDb, 's1', 10, 'stopped');
    await state().load('v1');
    expect(state().status).toBe('ready');
    expect(state().stats).toHaveLength(1);
    expect(state().loadedAt).toBeGreaterThan(0);
  });

  it('goes to an error state when the database fails, and recovers on retry', async () => {
    const good = mockDb;
    mockDb = { ...good, all: async () => Promise.reject(new Error('boom')) } as SqlDatabase;
    await state().load('v1');
    expect(state().status).toBe('error');
    mockDb = good;
    await state().load('v1');
    expect(state().status).toBe('ready');
  });

  it('clear forgets everything in memory', async () => {
    await state().load('v1');
    await state().recordRead(report(), 5000);
    state().clear();
    expect(state()).toMatchObject({ status: 'idle', vehicleId: null, reads: [], codeSave: null });
  });
});

it('uses diagnostic context captured before a vehicle switch', async () => {
 await state().load('v1');
 useVehicleStore.setState({ activeId: 'v2', vehicles: [{ ...vehicle, id: 'v2', nickname: 'Other' }] });
 await state().recordRead(report(), 5000, { vehicleId: 'v1', vehicleName: 'Corolla', simulated: true });
 await state().setIncludeSimulated(true);
 expect(state().reads[0]).toMatchObject({ vehicleId: 'v1', simulated: true });
});
it('does not restore an error after a cleared pending health load', async () => {
 let reject!: (e: Error) => void;
 const gate = new Promise<never>((_, r) => { reject = r; });
 mockDb = { ...mockDb, all: () => gate };
 const loading = state().load('v1');
 await Promise.resolve();
 state().clear();
 reject(new Error('late failure'));
 await loading;
 expect(state().status).toBe('idle');
 expect(state().includeSimulated).toBe(false);
});

it('flush waits for an in-flight diagnostic write before data can be erased', async () => {
 let release!: () => void;
 const gate = new Promise<void>(resolve => { release = resolve; });
 const original = mockDb;
 mockDb = { ...original, transaction: async fn => { await gate; return original.transaction(fn); } };
 const saving = state().recordRead(report(), 5000);
 let flushed = false;
 const flushing = state().flush().then(() => { flushed = true; });
 await Promise.resolve();
 expect(flushed).toBe(false);
 release();
 await saving;
 await flushing;
 expect(flushed).toBe(true);
});
