// An in-memory SQLite (sql.js) behind the app's SqlDatabase interface, with the real migrations applied.
import initSqlJs from 'sql.js';
import { runMigrations } from '@/data/database/migrations';
import type { SqlDatabase, SqlParam } from '@/data/database/types';

export async function createMigratedDb(): Promise<SqlDatabase> {
  const SQL = await initSqlJs();
  const raw = new SQL.Database();
  raw.exec('PRAGMA foreign_keys = ON');

  const query = <T>(sql: string, params: SqlParam[]): T[] => {
    const stmt = raw.prepare(sql);
    stmt.bind(params);
    const rows: T[] = [];
    while (stmt.step()) rows.push(stmt.getAsObject() as T);
    stmt.free();
    return rows;
  };

  const db: SqlDatabase = {
    exec: async (sql) => {
      raw.exec(sql);
    },
    run: async (sql, params = []) => {
      raw.run(sql, params);
      return { changes: raw.getRowsModified() };
    },
    all: async <T>(sql: string, params: SqlParam[] = []) => query<T>(sql, params),
    first: async <T>(sql: string, params: SqlParam[] = []) => query<T>(sql, params)[0] ?? null,
    transaction: async <T>(fn: (db: SqlDatabase) => Promise<T>) => {
      raw.exec('BEGIN');
      try {
        const result = await fn(db);
        raw.exec('COMMIT');
        return result;
      } catch (error) {
        raw.exec('ROLLBACK');
        throw error;
      }
    },
  };
  await runMigrations(db);
  return db;
}
