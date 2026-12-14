import { eraseAllRows } from '@/data/repositories/dataRepository';
import { clearPreferences, loadPreferences, savePreferences, DEFAULT_PREFERENCES } from '@/data/repositories/preferencesRepository';
import { appendSamples, createSession, deleteAllSessions, listSessions } from '@/data/repositories/sessionRepository';
import { createVehicle, listVehicles } from '@/data/repositories/vehicleRepository';
import { createMigratedDb } from '../helpers/sqlDb';

async function seed() {
  const db = await createMigratedDb();
  await createVehicle(db, { nickname: 'Civic', make: 'Honda', model: 'Civic', year: 2012 }, 'v1', 1);
  await createSession(db, { id: 's1', vehicleId: 'v1', vehicleName: 'Civic', adapterName: 'Sim', simulated: true, startedAt: 10 });
  await appendSamples(db, 's1', [{ sensorId: 'engine.rpm', t: 0, value: 800 }]);
  return db;
}

describe('data deletion', () => {
  it('deleting sessions keeps vehicles', async () => {
    const db = await seed();
    await deleteAllSessions(db);
    expect(await listSessions(db)).toHaveLength(0);
    expect(await listVehicles(db)).toHaveLength(1);
    expect(await db.first('SELECT 1 AS n FROM samples')).toBeNull();
  });

  it('erasing everything empties every table', async () => {
    const db = await seed();
    await db.run("INSERT INTO performance_runs VALUES ('run', 1, '{}')");
    await db.run("INSERT INTO diagnostic_reads (id, vehicle_id, read_at) VALUES ('read', 'v1', 1)");
    await db.run("INSERT INTO dtc_findings VALUES ('read', 'P0301', 'stored')");
    await db.run("INSERT INTO maintenance_records (id, vehicle_id, kind, title, done_on, created_at) VALUES ('m', 'v1', 'oil', 'Oil', '2026-01-01', 1)");
    await eraseAllRows(db);
    for (const table of ['performance_runs', 'diagnostic_reads', 'dtc_findings', 'maintenance_records']) {
      expect(await db.first(`SELECT 1 FROM ${table}`)).toBeNull();
    }
    expect(await listSessions(db)).toHaveLength(0);
    expect(await listVehicles(db)).toHaveLength(0);
    expect(await db.first('SELECT 1 AS n FROM samples')).toBeNull();
    expect(await db.first('SELECT 1 AS n FROM settings')).toBeNull();
  });

  it('clears saved preferences back to defaults', async () => {
    const store = new Map<string, string>();
    const kv = {
      getItem: async (k: string) => store.get(k) ?? null,
      setItem: async (k: string, v: string) => void store.set(k, v),
      removeItem: async (k: string) => void store.delete(k),
    };
    await savePreferences(kv, { ...DEFAULT_PREFERENCES, pollSpeed: 'fast' });
    expect((await loadPreferences(kv)).pollSpeed).toBe('fast');
    await clearPreferences(kv);
    expect((await loadPreferences(kv)).pollSpeed).toBe('normal');
  });
});
