import type { SqlDatabase } from '../database/types';

/** Removes every vehicle, setting, session and sample in one transaction. */
export async function eraseAllRows(db: SqlDatabase): Promise<void> {
  await db.transaction(async (db) => {
    await db.run('DELETE FROM maintenance_records');
    await db.run('DELETE FROM dtc_findings');
    await db.run('DELETE FROM diagnostic_reads');
    await db.run('DELETE FROM performance_runs');
    await db.run('DELETE FROM samples');
    await db.run('DELETE FROM sessions');
    await db.run('DELETE FROM vehicles');
    await db.run('DELETE FROM settings');
  });
}
