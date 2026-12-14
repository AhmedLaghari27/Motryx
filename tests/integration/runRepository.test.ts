import { saveRun, listRuns, deleteRun } from '@/data/repositories/runRepository';
import { eraseAllRows } from '@/data/repositories/dataRepository';
import { runMigrations } from '@/data/database/migrations';
import { createMigratedDb } from '../helpers/sqlDb';
import { result } from '../helpers/runResult';
it('persists all run types, upserts the checkpoint and lists newest first', async () => {
  const db = await createMigratedDb();
  await saveRun(db, result({ status: 'invalid', reason: 'interrupted', endedAt: null }));
  await saveRun(db, result());
  await saveRun(
    db,
    result({ id: 'run2', createdAt: 1700000020000, status: 'cancelled', reason: 'user' }),
  );
  const rows = await listRuns(db);
  expect(rows.map((r) => r.id)).toEqual(['run2', 'run1']);
  expect(rows[1]).toEqual(result());
  await deleteRun(db, 'run2');
  expect(await listRuns(db)).toEqual([result()]);
  await eraseAllRows(db);
  expect(await listRuns(db)).toEqual([]);
});
it.each([1, 2])(
  'migrates version %i without losing existing settings, then is idempotent',
  async (version) => {
    const db = await createMigratedDb();
    await db.exec("DROP TABLE dtc_findings; DROP TABLE diagnostic_reads; DROP TABLE maintenance_records; DROP TABLE performance_runs; INSERT INTO settings VALUES ('test', 'keep');");
    if (version === 1) await db.exec('DROP TABLE samples; DROP TABLE sessions;');
    await db.exec(`PRAGMA user_version = ${version}`);
    expect(await runMigrations(db)).toBe(4);
    expect(await runMigrations(db)).toBe(4);
    expect(await db.first('SELECT value FROM settings WHERE key = ?', ['test'])).toEqual({
      value: 'keep',
    });
    await saveRun(db, result());
    expect(await listRuns(db)).toHaveLength(1);
  },
);
it('rejects malformed records and surfaces corrupt persisted data', async () => {
  const db = await createMigratedDb();
  await expect(saveRun(db, result({ elapsedMs: -1 }))).rejects.toThrow();
  await db.run('INSERT INTO performance_runs VALUES (?, ?, ?)', ['bad', 1, '{bad']);
  await expect(listRuns(db)).rejects.toThrow();
});
