import {
  deleteDiagnosticHistory,
  deleteMaintenance,
  listDiagnosticReads,
  listMaintenance,
  listSessionSensorStats,
  saveDiagnosticRead,
  saveMaintenance,
} from '@/data/repositories/healthRepository';
import { eraseAllRows } from '@/data/repositories/dataRepository';
import { appendSamples, createSession, finishSession } from '@/data/repositories/sessionRepository';
import { createVehicle, deleteVehicle } from '@/data/repositories/vehicleRepository';
import type { DiagnosticRead, MaintenanceRecord } from '@/core/health/types';
import type { SqlDatabase } from '@/data/database/types';
import { createMigratedDb } from '../helpers/sqlDb';

const read = (id: string, over: Partial<DiagnosticRead> = {}): DiagnosticRead => ({
  id,
  vehicleId: 'v1',
  vehicleName: 'Corolla',
  readAt: 1000,
  simulated: false,
  answered: { stored: true, pending: true, permanent: false },
  findings: [{ code: 'P0301', list: 'stored' }],
  ...over,
});

const record = (id: string, over: Partial<MaintenanceRecord> = {}): MaintenanceRecord => ({
  id,
  vehicleId: 'v1',
  kind: 'oil',
  title: 'Oil change',
  doneOn: '2026-01-01',
  odometerKm: 80000.5,
  notes: 'Used 5W-30, "synthetic"',
  nextDueOn: '2026-07-01',
  nextDueKm: 90000,
  createdAt: 1,
  ...over,
});

let db: SqlDatabase;
beforeEach(async () => {
  db = await createMigratedDb();
});

describe('fault code history', () => {
  it('saves a reading with its codes and which lists answered, and reads it back oldest first', async () => {
    await saveDiagnosticRead(db, read('b', { readAt: 2000, findings: [] }));
    await saveDiagnosticRead(db, read('a', { findings: [{ code: 'P0301', list: 'stored' }, { code: 'P0420', list: 'pending' }] }));
    const reads = await listDiagnosticReads(db, 'v1', false);
    expect(reads.map((r) => r.id)).toEqual(['a', 'b']);
    expect(reads[0]).toEqual(read('a', { findings: [{ code: 'P0301', list: 'stored' }, { code: 'P0420', list: 'pending' }] }));
    expect(reads[1]?.answered).toEqual({ stored: true, pending: true, permanent: false });
    expect(reads[1]?.findings).toEqual([]);
  });

  it('keeps vehicles apart and leaves simulator readings out unless asked', async () => {
    await saveDiagnosticRead(db, read('real'));
    await saveDiagnosticRead(db, read('fake', { simulated: true, readAt: 2000 }));
    await saveDiagnosticRead(db, read('other', { vehicleId: 'v2' }));
    expect((await listDiagnosticReads(db, 'v1', false)).map((r) => r.id)).toEqual(['real']);
    expect((await listDiagnosticReads(db, 'v1', true)).map((r) => r.id)).toEqual(['real', 'fake']);
    expect((await listDiagnosticReads(db, 'v2', false)).map((r) => r.id)).toEqual(['other']);
    expect(await listDiagnosticReads(db, 'nobody', true)).toEqual([]);
  });

  it('saves a reading and its codes together, or neither', async () => {
    await expect(
      saveDiagnosticRead(db, read('dup', { findings: [{ code: 'P0301', list: 'stored' }, { code: 'P0301', list: 'stored' }] })),
    ).resolves.toBeUndefined();
    await saveDiagnosticRead(db, read('x'));
    await expect(saveDiagnosticRead(db, read('x'))).rejects.toThrow();
    expect(await listDiagnosticReads(db, 'v1', true)).toHaveLength(2);
    const orphans = await db.first<{ n: number }>('SELECT COUNT(*) AS n FROM dtc_findings WHERE read_id NOT IN (SELECT id FROM diagnostic_reads)');
    expect(orphans?.n).toBe(0);
  });

  it('deletes one vehicle history including its codes', async () => {
    await saveDiagnosticRead(db, read('a'));
    await saveDiagnosticRead(db, read('b', { vehicleId: 'v2' }));
    await deleteDiagnosticHistory(db, 'v1');
    expect(await listDiagnosticReads(db, 'v1', true)).toEqual([]);
    expect(await listDiagnosticReads(db, 'v2', true)).toHaveLength(1);
    expect((await db.first<{ n: number }>('SELECT COUNT(*) AS n FROM dtc_findings'))?.n).toBe(1);
  });
});

describe('maintenance records', () => {
  it('saves, lists newest work first, edits in place and deletes', async () => {
    await saveMaintenance(db, record('a'));
    await saveMaintenance(db, record('b', { doneOn: '2026-03-01', kind: 'tyres', title: 'Tyres', nextDueOn: null, nextDueKm: null, odometerKm: null }));
    expect((await listMaintenance(db, 'v1')).map((r) => r.id)).toEqual(['b', 'a']);
    expect((await listMaintenance(db, 'v1'))[1]).toEqual(record('a'));

    await saveMaintenance(db, record('a', { title: 'Oil and filter', createdAt: 999 }));
    const [, a] = await listMaintenance(db, 'v1');
    expect(a?.title).toBe('Oil and filter');
    expect(a?.createdAt).toBe(1); // editing does not change when it was first entered

    await deleteMaintenance(db, 'a');
    expect((await listMaintenance(db, 'v1')).map((r) => r.id)).toEqual(['b']);
    expect(await listMaintenance(db, 'v2')).toEqual([]);
  });
});

describe('sensor history from sessions', () => {
  const session = async (id: string, startedAt: number, over: { vehicleId?: string; simulated?: boolean; end?: boolean; values?: number[] } = {}) => {
    await createSession(db, { id, vehicleId: over.vehicleId ?? 'v1', vehicleName: 'Corolla', adapterName: null, simulated: over.simulated ?? false, startedAt });
    await appendSamples(db, id, (over.values ?? [80, 90, 100]).map((value, i) => ({ sensorId: 'temp.coolant', t: i, value })));
    if (over.end !== false) await finishSession(db, id, startedAt + 100, 'stopped');
  };

  it('gives one row per finished session and sensor, oldest first', async () => {
    await session('b', 2000, { values: [10, 20] });
    await session('a', 1000);
    expect(await listSessionSensorStats(db, 'v1', false)).toEqual([
      { sessionId: 'a', startedAt: 1000, simulated: false, sensorId: 'temp.coolant', count: 3, avg: 90, min: 80, max: 100 },
      { sessionId: 'b', startedAt: 2000, simulated: false, sensorId: 'temp.coolant', count: 2, avg: 15, min: 10, max: 20 },
    ]);
  });

  it('leaves out other vehicles, simulator sessions (unless asked) and a session still recording', async () => {
    await session('mine', 1000);
    await session('other', 2000, { vehicleId: 'v2' });
    await session('fake', 3000, { simulated: true });
    await session('open', 4000, { end: false });
    expect((await listSessionSensorStats(db, 'v1', false)).map((s) => s.sessionId)).toEqual(['mine']);
    expect((await listSessionSensorStats(db, 'v1', true)).map((s) => s.sessionId)).toEqual(['mine', 'fake']);
  });
});

describe('vehicle delete and erase', () => {
  it('deleting a vehicle removes its health data and keeps others and recorded sessions', async () => {
    await createVehicle(db, { nickname: 'A', make: null, model: null, year: null }, 'v1', 1);
    await createVehicle(db, { nickname: 'B', make: null, model: null, year: null }, 'v2', 2);
    await saveDiagnosticRead(db, read('a'));
    await saveDiagnosticRead(db, read('b', { vehicleId: 'v2' }));
    await saveMaintenance(db, record('m1'));
    await saveMaintenance(db, record('m2', { vehicleId: 'v2' }));
    await createSession(db, { id: 's', vehicleId: 'v1', vehicleName: 'A', adapterName: null, simulated: false, startedAt: 1 });

    await deleteVehicle(db, 'v1');
    expect(await listDiagnosticReads(db, 'v1', true)).toEqual([]);
    expect(await listMaintenance(db, 'v1')).toEqual([]);
    expect(await listDiagnosticReads(db, 'v2', true)).toHaveLength(1);
    expect(await listMaintenance(db, 'v2')).toHaveLength(1);
    expect((await db.first<{ n: number }>('SELECT COUNT(*) AS n FROM sessions'))?.n).toBe(1);
  });

  it('erase removes everything health-related', async () => {
    await saveDiagnosticRead(db, read('a'));
    await saveMaintenance(db, record('m1'));
    await eraseAllRows(db);
    for (const table of ['diagnostic_reads', 'dtc_findings', 'maintenance_records']) {
      expect((await db.first<{ n: number }>(`SELECT COUNT(*) AS n FROM ${table}`))?.n).toBe(0);
    }
  });
});
