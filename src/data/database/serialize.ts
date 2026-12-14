import type { SqlDatabase } from './types';

/** Keep unrelated operations out of another caller's transaction on the shared connection. */
export function serializeDatabase(connection: SqlDatabase): SqlDatabase {
  let pending: Promise<unknown> = Promise.resolve();
  const queue = <T>(work: () => Promise<T>): Promise<T> => {
    const result = pending.then(work);
    pending = result.catch(() => undefined);
    return result;
  };
  return {
    exec: (sql) => queue(() => connection.exec(sql)),
    run: (sql, params) => queue(() => connection.run(sql, params)),
    all: <T>(sql: string, params = []) => queue(() => connection.all<T>(sql, params)),
    first: <T>(sql: string, params = []) => queue(() => connection.first<T>(sql, params)),
    transaction: (work) => queue(() => connection.transaction(work)),
  };
}
