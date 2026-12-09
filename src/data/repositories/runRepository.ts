import { RunResultSchema, type RunResult } from '@/core/performance/results';
import type { SqlDatabase } from '../database/types';
export async function saveRun(db: SqlDatabase, result: RunResult): Promise<void> {
  const r = RunResultSchema.parse(result);
  await db.run(
    'INSERT INTO performance_runs (id, created_at, payload) VALUES (?, ?, ?) ON CONFLICT(id) DO UPDATE SET payload = excluded.payload',
    [r.id, r.createdAt, JSON.stringify(r)],
  );
}
export async function listRuns(db: SqlDatabase): Promise<RunResult[]> {
  const rows = await db.all<{ payload: string }>(
    'SELECT payload FROM performance_runs ORDER BY created_at DESC, id DESC',
  );
  // Corrupt records surface as a load error; never silently disappear or become invented results.
  return rows.map((r) => RunResultSchema.parse(JSON.parse(r.payload)));
}
export async function deleteRun(db: SqlDatabase, id: string): Promise<void> {
  await db.run('DELETE FROM performance_runs WHERE id = ?', [id]);
}
