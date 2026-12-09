import { createRunHistoryStore } from '@/state/runHistory.store';
import { result } from '../helpers/runResult';
import type { RunResult } from '@/core/performance/results';
jest.mock('@/data/database/database', () => ({ getDatabase: jest.fn() }));
it('keeps failed writes visible and retries the latest terminal record, not an old checkpoint', async () => {
  const rows = new Map<string, RunResult>();
  let fail = true;
  const save = jest.fn(async (r: RunResult) => {
    if (fail) throw Error('full');
    rows.set(r.id, r);
  });
  const repo = {
    save,
    list: async () => [...rows.values()],
    remove: async (id: string) => {
      rows.delete(id);
    },
  };
  const store = createRunHistoryStore(repo);
  store.getState().save(result({ status: 'invalid', reason: 'interrupted' }));
  store.getState().save(result());
  await store.getState().flush();
  expect(store.getState().pending).toBe(1);
  expect(store.getState().error).toMatch(/Could not save/);
  await store.getState().load();
  expect(store.getState().runs[0]?.status).toBe('completed');
  fail = false;
  await store.getState().retry();
  expect(store.getState().pending).toBe(0);
  const restarted = createRunHistoryStore(repo);
  await restarted.getState().load();
  expect(restarted.getState().runs).toEqual([result()]);
  expect(await restarted.getState().remove('run1')).toBe(true);
  await restarted.getState().load();
  expect(restarted.getState().runs).toEqual([]);
});
it('serializes saves before deletion so pending writes cannot resurrect a deleted run', async () => {
  const operations: string[] = [];
  const store = createRunHistoryStore({
    list: async () => [],
    save: async () => {
      operations.push('save');
    },
    remove: async () => {
      operations.push('delete');
    },
  });
  store.getState().save(result());
  await store.getState().remove('run1');
  await store.getState().retry();
  expect(operations).toEqual(['save', 'delete']);
  expect(store.getState().pending).toBe(0);
});
it('shows load and delete failures without deleting the visible run', async () => {
  const store = createRunHistoryStore({
    list: async () => {
      throw Error();
    },
    save: async () => {},
    remove: async () => {
      throw Error();
    },
  });
  store.getState().save(result());
  await store.getState().load();
  expect(store.getState().error).toMatch(/read/);
  expect(await store.getState().remove('run1')).toBe(false);
  expect(store.getState().runs).toHaveLength(1);
});
