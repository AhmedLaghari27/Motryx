import type { SqlDatabase } from '@/data/database/types';
import {
  appendSamples,
  closeInterruptedSessions,
  createSession,
  deleteAllSessions,
  deleteSession,
  finishSession,
  getSession,
  getSessionStats,
  listSessions,
} from '@/data/repositories/sessionRepository';
import { createMigratedDb } from '../helpers/sqlDb';

const make = (id: string, startedAt: number, over = {}) => ({
  id,
  vehicleId: 'veh_1',
  vehicleName: 'My car',
  adapterName: 'OBDII',
  simulated: false,
  startedAt,
  ...over,
});

describe('session repository (real SQL)', () => {
  let db: SqlDatabase;
  beforeEach(async () => {
    db = await createMigratedDb();
  });

  it('saves a session, its samples and a running count', async () => {
    await createSession(db, make('a', 1000));
    await appendSamples(db, 'a', [
      { sensorId: 'engine.rpm', t: 0, value: 800 },
      { sensorId: 'engine.rpm', t: 250, value: 1000 },
      { sensorId: 'temp.coolant', t: 300, value: 90 },
    ]);
    await appendSamples(db, 'a', [{ sensorId: 'engine.rpm', t: 500, value: 1200 }]);
    await finishSession(db, 'a', 5000, 'stopped');

    expect(await getSession(db, 'a')).toEqual({ ...make('a', 1000), endedAt: 5000, endReason: 'stopped', sampleCount: 4 });
    expect(await getSessionStats(db, 'a')).toEqual([
      { sensorId: 'engine.rpm', count: 3, min: 800, avg: 1000, max: 1200 },
      { sensorId: 'temp.coolant', count: 1, min: 90, avg: 90, max: 90 },
    ]);
  });

  it('writes large batches and keeps simulated sessions marked', async () => {
    await createSession(db, make('big', 1, { simulated: true }));
    await appendSamples(db, 'big', Array.from({ length: 1000 }, (_, i) => ({ sensorId: 'engine.rpm', t: i, value: i })));
    const session = await getSession(db, 'big');
    expect(session).toMatchObject({ sampleCount: 1000, simulated: true });
  });

  it('lists newest first and does not end a session twice', async () => {
    await createSession(db, make('old', 1000));
    await createSession(db, make('new', 2000));
    await finishSession(db, 'old', 1500, 'stopped');
    await finishSession(db, 'old', 9999, 'error');
    expect((await listSessions(db)).map((s) => s.id)).toEqual(['new', 'old']);
    expect(await getSession(db, 'old')).toMatchObject({ endedAt: 1500, endReason: 'stopped' });
  });

  it('closes sessions a crash left open, at their last sample, but not the current one', async () => {
    await createSession(db, make('crashed', 1000));
    await appendSamples(db, 'crashed', [{ sensorId: 'engine.rpm', t: 4000, value: 900 }]);
    await createSession(db, make('empty', 2000));
    await createSession(db, make('current', 3000));
    await closeInterruptedSessions(db, 'current');
    expect(await getSession(db, 'crashed')).toMatchObject({ endedAt: 5000, endReason: 'interrupted' });
    expect(await getSession(db, 'empty')).toMatchObject({ endedAt: 2000, endReason: 'interrupted' });
    expect(await getSession(db, 'current')).toMatchObject({ endedAt: null, endReason: null });
  });

  it('deletes one session with its samples, or everything', async () => {
    for (const id of ['a', 'b']) {
      await createSession(db, make(id, 1));
      await appendSamples(db, id, [{ sensorId: 'engine.rpm', t: 0, value: 1 }]);
    }
    await deleteSession(db, 'a');
    expect(await getSessionStats(db, 'a')).toEqual([]);
    expect(await getSessionStats(db, 'b')).toHaveLength(1);
    await deleteAllSessions(db);
    expect(await listSessions(db)).toEqual([]);
    expect((await db.first<{ n: number }>('SELECT COUNT(*) AS n FROM samples'))?.n).toBe(0);
  });

  it('rolls back a failed batch, count included', async () => {
    await createSession(db, make('a', 1));
    await expect(appendSamples(db, 'a', [{ sensorId: 'engine.rpm', t: 0, value: Number.NaN }])).rejects.toBeDefined();
    expect((await getSession(db, 'a'))?.sampleCount).toBe(0);
  });
});

it('hides simulated sessions by default and includes them only when requested', async () => {
 const db = await createMigratedDb();
 await createSession(db, make('real', 1));
 await createSession(db, make('sim', 2, { simulated: true }));
 expect((await listSessions(db)).map(s => s.id)).toEqual(['real']);
 expect((await listSessions(db, true)).map(s => s.id)).toEqual(['sim', 'real']);
});
