import type { SqlDatabase } from './types';

export type Migration = { version: number; name: string; statements: string[] };

/**
 * Forward-only schema history. Never edit a shipped migration: add a new one.
 * The schema version is stored in SQLite's PRAGMA user_version.
 */
export const MIGRATIONS: readonly Migration[] = [
  {
    version: 1,
    name: 'vehicles and settings',
    statements: [
      `CREATE TABLE vehicles (
         id         TEXT PRIMARY KEY NOT NULL,
         nickname   TEXT NOT NULL,
         make       TEXT,
         model      TEXT,
         year       INTEGER,
         created_at INTEGER NOT NULL,
         updated_at INTEGER NOT NULL
       )`,
      `CREATE TABLE settings (
         key   TEXT PRIMARY KEY NOT NULL,
         value TEXT NOT NULL
       )`,
    ],
  },
  {
    version: 2,
    name: 'recorded sessions and samples',
    statements: [
      `CREATE TABLE sessions (
         id           TEXT PRIMARY KEY NOT NULL,
         vehicle_id   TEXT,
         vehicle_name TEXT,
         adapter_name TEXT,
         simulated    INTEGER NOT NULL DEFAULT 0,
         started_at   INTEGER NOT NULL,
         ended_at     INTEGER,
         end_reason   TEXT,
         sample_count INTEGER NOT NULL DEFAULT 0
       )`,
      'CREATE INDEX sessions_started_at ON sessions (started_at DESC)',
      `CREATE TABLE samples (
         session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
         sensor_id  TEXT NOT NULL,
         t          INTEGER NOT NULL,
         value      REAL NOT NULL
       )`,
      'CREATE INDEX samples_by_session ON samples (session_id, sensor_id, t)',
    ],
  },
  {
    version: 3,
    name: 'performance run history',
    statements: [
      'CREATE TABLE performance_runs (id TEXT PRIMARY KEY NOT NULL, created_at INTEGER NOT NULL, payload TEXT NOT NULL)',
      'CREATE INDEX performance_runs_date ON performance_runs (created_at DESC)',
    ],
  },
  {
    version: 4,
    name: 'vehicle health: fault code history and maintenance records',
    statements: [
      // One row per time the codes were read. The ok flags say which lists the car actually answered,
      // so a missing code is only called "gone" when that list was answered.
      `CREATE TABLE diagnostic_reads (
         id            TEXT PRIMARY KEY NOT NULL,
         vehicle_id    TEXT NOT NULL,
         vehicle_name  TEXT,
         read_at       INTEGER NOT NULL,
         simulated     INTEGER NOT NULL DEFAULT 0,
         stored_ok     INTEGER NOT NULL DEFAULT 0,
         pending_ok    INTEGER NOT NULL DEFAULT 0,
         permanent_ok  INTEGER NOT NULL DEFAULT 0
       )`,
      'CREATE INDEX diagnostic_reads_vehicle ON diagnostic_reads (vehicle_id, read_at DESC)',
      `CREATE TABLE dtc_findings (
         read_id TEXT NOT NULL REFERENCES diagnostic_reads(id) ON DELETE CASCADE,
         code    TEXT NOT NULL,
         list    TEXT NOT NULL
       )`,
      'CREATE INDEX dtc_findings_read ON dtc_findings (read_id)',
      // Written by the person, never inferred. Dates are plain YYYY-MM-DD so time zones cannot move them.
      `CREATE TABLE maintenance_records (
         id            TEXT PRIMARY KEY NOT NULL,
         vehicle_id    TEXT NOT NULL,
         kind          TEXT NOT NULL,
         title         TEXT NOT NULL,
         done_on       TEXT NOT NULL,
         odometer_km   REAL,
         notes         TEXT NOT NULL DEFAULT '',
         next_due_on   TEXT,
         next_due_km   REAL,
         created_at    INTEGER NOT NULL
       )`,
      'CREATE INDEX maintenance_by_vehicle ON maintenance_records (vehicle_id, done_on DESC)',
    ],
  },
];

export function assertValidMigrations(migrations: readonly Migration[]): void {
  migrations.forEach((m, i) => {
    if (m.version !== i + 1) {
      throw new Error(
        `Migration versions must be 1, 2, 3... in order. Found ${m.version} at position ${i + 1}.`,
      );
    }
    if (m.statements.length === 0) throw new Error(`Migration ${m.version} has no statements.`);
  });
}

/** Applies pending migrations, each in its own transaction. Returns the resulting schema version. */
export async function runMigrations(
  db: SqlDatabase,
  migrations: readonly Migration[] = MIGRATIONS,
): Promise<number> {
  assertValidMigrations(migrations);
  const latest = migrations.length;

  const row = await db.first<{ user_version: number }>('PRAGMA user_version');
  const current = row?.user_version ?? 0;

  if (current > latest) {
    throw new Error(
      `Database version ${current} is newer than this app supports (${latest}). Update Motryx.`,
    );
  }

  for (const migration of migrations.filter((m) => m.version > current)) {
    await db.transaction(async (db) => {
      for (const statement of migration.statements) await db.exec(statement);
      await db.exec(`PRAGMA user_version = ${migration.version}`);
    });
  }
  return latest;
}
