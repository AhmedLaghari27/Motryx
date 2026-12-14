import { DTC_LISTS, type DiagnosticRead, type DtcFinding, type DtcList, type MaintenanceRecord, type SessionSensorStat } from '@/core/health/types';
import type { SqlDatabase, SqlParam } from '../database/types';

// ---- fault code history -----------------------------------------------------------------------

export async function saveDiagnosticRead(db: SqlDatabase, read: DiagnosticRead): Promise<void> {
  await db.transaction(async (db) => {
    await db.run(
      `INSERT INTO diagnostic_reads (id, vehicle_id, vehicle_name, read_at, simulated, stored_ok, pending_ok, permanent_ok)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        read.id,
        read.vehicleId,
        read.vehicleName,
        read.readAt,
        read.simulated ? 1 : 0,
        read.answered.stored ? 1 : 0,
        read.answered.pending ? 1 : 0,
        read.answered.permanent ? 1 : 0,
      ],
    );
    for (const f of read.findings) {
      await db.run('INSERT INTO dtc_findings (read_id, code, list) VALUES (?, ?, ?)', [read.id, f.code, f.list]);
    }
  });
}

type ReadRow = {
  id: string;
  vehicle_id: string;
  vehicle_name: string | null;
  read_at: number;
  simulated: number;
  stored_ok: number;
  pending_ok: number;
  permanent_ok: number;
};

/** Oldest first, so the history reads in the order it happened. */
export async function listDiagnosticReads(
  db: SqlDatabase,
  vehicleId: string,
  includeSimulated: boolean,
): Promise<DiagnosticRead[]> {
  const rows = await db.all<ReadRow>(
    `SELECT id, vehicle_id, vehicle_name, read_at, simulated, stored_ok, pending_ok, permanent_ok
       FROM diagnostic_reads
      WHERE vehicle_id = ? ${includeSimulated ? '' : 'AND simulated = 0'}
      ORDER BY read_at ASC, id ASC`,
    [vehicleId],
  );
  if (rows.length === 0) return [];
  const findings = await db.all<{ read_id: string; code: string; list: string }>(
    `SELECT read_id, code, list FROM dtc_findings
      WHERE read_id IN (SELECT id FROM diagnostic_reads WHERE vehicle_id = ? ${includeSimulated ? '' : 'AND simulated = 0'})`,
    [vehicleId],
  );
  const byRead = new Map<string, DtcFinding[]>();
  for (const f of findings) {
    if (!DTC_LISTS.includes(f.list as DtcList)) continue; // an unknown list is ignored, never guessed at
    const list = byRead.get(f.read_id) ?? [];
    list.push({ code: f.code, list: f.list as DtcList });
    byRead.set(f.read_id, list);
  }
  return rows.map((r) => ({
    id: r.id,
    vehicleId: r.vehicle_id,
    vehicleName: r.vehicle_name,
    readAt: r.read_at,
    simulated: r.simulated === 1,
    answered: { stored: r.stored_ok === 1, pending: r.pending_ok === 1, permanent: r.permanent_ok === 1 },
    findings: byRead.get(r.id) ?? [],
  }));
}

export async function deleteDiagnosticHistory(db: SqlDatabase, vehicleId: string): Promise<void> {
  await db.transaction(async (db) => {
    await db.run('DELETE FROM dtc_findings WHERE read_id IN (SELECT id FROM diagnostic_reads WHERE vehicle_id = ?)', [vehicleId]);
    await db.run('DELETE FROM diagnostic_reads WHERE vehicle_id = ?', [vehicleId]);
  });
}

// ---- maintenance records ----------------------------------------------------------------------

type MaintenanceRow = {
  id: string;
  vehicle_id: string;
  kind: string;
  title: string;
  done_on: string;
  odometer_km: number | null;
  notes: string;
  next_due_on: string | null;
  next_due_km: number | null;
  created_at: number;
};

const toRecord = (r: MaintenanceRow): MaintenanceRecord => ({
  id: r.id,
  vehicleId: r.vehicle_id,
  kind: r.kind as MaintenanceRecord['kind'],
  title: r.title,
  doneOn: r.done_on,
  odometerKm: r.odometer_km,
  notes: r.notes,
  nextDueOn: r.next_due_on,
  nextDueKm: r.next_due_km,
  createdAt: r.created_at,
});

/** Newest first. */
export async function listMaintenance(db: SqlDatabase, vehicleId: string): Promise<MaintenanceRecord[]> {
  const rows = await db.all<MaintenanceRow>(
    `SELECT id, vehicle_id, kind, title, done_on, odometer_km, notes, next_due_on, next_due_km, created_at
       FROM maintenance_records WHERE vehicle_id = ? ORDER BY done_on DESC, created_at DESC, id DESC`,
    [vehicleId],
  );
  return rows.map(toRecord);
}

export async function saveMaintenance(db: SqlDatabase, r: MaintenanceRecord): Promise<void> {
  await db.run(
    `INSERT INTO maintenance_records (id, vehicle_id, kind, title, done_on, odometer_km, notes, next_due_on, next_due_km, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET kind = excluded.kind, title = excluded.title, done_on = excluded.done_on,
       odometer_km = excluded.odometer_km, notes = excluded.notes, next_due_on = excluded.next_due_on,
       next_due_km = excluded.next_due_km`,
    [r.id, r.vehicleId, r.kind, r.title, r.doneOn, r.odometerKm, r.notes, r.nextDueOn, r.nextDueKm, r.createdAt],
  );
}

export async function deleteMaintenance(db: SqlDatabase, id: string): Promise<void> {
  await db.run('DELETE FROM maintenance_records WHERE id = ?', [id]);
}

// ---- sensor history from recorded sessions ----------------------------------------------------

/**
 * One row per finished session and sensor: how many samples, and their average, lowest and highest.
 * Only the sessions recorded for this vehicle count. A session still recording is left out.
 */
export async function listSessionSensorStats(
  db: SqlDatabase,
  vehicleId: string,
  includeSimulated: boolean,
): Promise<SessionSensorStat[]> {
  const params: SqlParam[] = [vehicleId];
  const rows = await db.all<{
    session_id: string;
    started_at: number;
    simulated: number;
    sensor_id: string;
    n: number;
    avg: number;
    min: number;
    max: number;
  }>(
    `SELECT s.id AS session_id, s.started_at AS started_at, s.simulated AS simulated, m.sensor_id AS sensor_id,
            COUNT(*) AS n, AVG(m.value) AS avg, MIN(m.value) AS min, MAX(m.value) AS max
       FROM sessions s JOIN samples m ON m.session_id = s.id
      WHERE s.vehicle_id = ? AND s.ended_at IS NOT NULL ${includeSimulated ? '' : 'AND s.simulated = 0'}
      GROUP BY s.id, m.sensor_id
      ORDER BY s.started_at ASC, s.id ASC, m.sensor_id ASC`,
    params,
  );
  return rows.map((r) => ({
    sessionId: r.session_id,
    startedAt: r.started_at,
    simulated: r.simulated === 1,
    sensorId: r.sensor_id,
    count: r.n,
    avg: r.avg,
    min: r.min,
    max: r.max,
  }));
}
