import type { EndReason, Sample, Session, SensorStats } from '@/types/session';
import type { SqlDatabase, SqlParam } from '../database/types';

type Row = {
  id: string;
  vehicle_id: string | null;
  vehicle_name: string | null;
  adapter_name: string | null;
  simulated: number;
  started_at: number;
  ended_at: number | null;
  end_reason: string | null;
  sample_count: number;
};

const COLUMNS =
  'id, vehicle_id, vehicle_name, adapter_name, simulated, started_at, ended_at, end_reason, sample_count';

const toSession = (r: Row): Session => ({
  id: r.id,
  vehicleId: r.vehicle_id,
  vehicleName: r.vehicle_name,
  adapterName: r.adapter_name,
  simulated: r.simulated === 1,
  startedAt: r.started_at,
  endedAt: r.ended_at,
  endReason: r.end_reason as EndReason | null,
  sampleCount: r.sample_count,
});

export type NewSession = Pick<Session, 'id' | 'vehicleId' | 'vehicleName' | 'adapterName' | 'simulated' | 'startedAt'>;

export async function createSession(db: SqlDatabase, s: NewSession): Promise<void> {
  await db.run(
    'INSERT INTO sessions (id, vehicle_id, vehicle_name, adapter_name, simulated, started_at) VALUES (?, ?, ?, ?, ?, ?)',
    [s.id, s.vehicleId, s.vehicleName, s.adapterName, s.simulated ? 1 : 0, s.startedAt],
  );
}

const ROWS_PER_INSERT = 150; // 4 values each, well under SQLite's variable limit

/** Writes a batch of samples and the session's running count in one transaction. */
export async function appendSamples(db: SqlDatabase, sessionId: string, samples: readonly Sample[]): Promise<void> {
  if (samples.length === 0) return;
  await db.transaction(async (db) => {
    for (let i = 0; i < samples.length; i += ROWS_PER_INSERT) {
      const chunk = samples.slice(i, i + ROWS_PER_INSERT);
      const params: SqlParam[] = chunk.flatMap((x) => [sessionId, x.sensorId, x.t, x.value]);
      await db.run(
        `INSERT INTO samples (session_id, sensor_id, t, value) VALUES ${chunk.map(() => '(?, ?, ?, ?)').join(', ')}`,
        params,
      );
    }
    await db.run('UPDATE sessions SET sample_count = sample_count + ? WHERE id = ?', [samples.length, sessionId]);
  });
}

export async function finishSession(db: SqlDatabase, id: string, endedAt: number, reason: EndReason): Promise<void> {
  await db.run('UPDATE sessions SET ended_at = ?, end_reason = ? WHERE id = ? AND ended_at IS NULL', [endedAt, reason, id]);
}

/**
 * A session left open by a crash or a closed app is ended at its last sample. The one being
 * recorded right now, if any, is left alone.
 */
export async function closeInterruptedSessions(db: SqlDatabase, exceptId: string | null): Promise<void> {
  await db.run(
    `UPDATE sessions
        SET ended_at = started_at + COALESCE((SELECT MAX(t) FROM samples WHERE session_id = sessions.id), 0),
            end_reason = 'interrupted'
      WHERE ended_at IS NULL AND id <> ?`,
    [exceptId ?? ''],
  );
}

/** Newest first. */
export async function listSessions(db: SqlDatabase, includeSimulated = false): Promise<Session[]> {
  const rows = await db.all<Row>(`SELECT ${COLUMNS} FROM sessions ${includeSimulated ? '' : 'WHERE simulated = 0'} ORDER BY started_at DESC, id DESC`);
  return rows.map(toSession);
}

export async function getSession(db: SqlDatabase, id: string): Promise<Session | null> {
  const row = await db.first<Row>(`SELECT ${COLUMNS} FROM sessions WHERE id = ?`, [id]);
  return row ? toSession(row) : null;
}

export async function getSessionStats(db: SqlDatabase, id: string): Promise<SensorStats[]> {
  const rows = await db.all<{ sensor_id: string; n: number; min: number; avg: number; max: number }>(
    `SELECT sensor_id, COUNT(*) AS n, MIN(value) AS min, AVG(value) AS avg, MAX(value) AS max
       FROM samples WHERE session_id = ? GROUP BY sensor_id ORDER BY sensor_id`,
    [id],
  );
  return rows.map((r) => ({ sensorId: r.sensor_id, count: r.n, min: r.min, avg: r.avg, max: r.max }));
}

export async function deleteSession(db: SqlDatabase, id: string): Promise<void> {
  await db.transaction(async (db) => {
    await db.run('DELETE FROM samples WHERE session_id = ?', [id]);
    await db.run('DELETE FROM sessions WHERE id = ?', [id]);
  });
}

export async function deleteAllSessions(db: SqlDatabase): Promise<void> {
  await db.transaction(async (db) => {
    await db.run('DELETE FROM samples');
    await db.run('DELETE FROM sessions');
  });
}
