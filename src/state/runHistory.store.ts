import { create } from 'zustand';
import { getDatabase } from '@/data/database/database';
import { deleteRun, listRuns, saveRun } from '@/data/repositories/runRepository';
import type { RunResult } from '@/core/performance/results';

type Repo = {
  list: () => Promise<RunResult[]>;
  save: (r: RunResult) => Promise<void>;
  remove: (id: string) => Promise<void>;
};
type HistoryState = {
  runs: RunResult[];
  latestId: string | null;
  busy: boolean;
  error: string | null;
  pending: number;
  load: () => Promise<void>;
  save: (r: RunResult) => void;
  retry: () => Promise<void>;
  remove: (id: string) => Promise<boolean>;
  flush: () => Promise<void>;
  clearMemory: () => void;
};
export function createRunHistoryStore(repo: Repo) {
  let queue: Promise<void> = Promise.resolve();
  const unsaved = new Map<string, RunResult>();
  const enqueue = (job: () => Promise<void>) => {
    queue = queue.then(job, job);
    return queue;
  };
  return create<HistoryState>((set, get) => {
    const persist = async (r: RunResult) => {
      try {
        await repo.save(r);
        if (unsaved.get(r.id) === r) unsaved.delete(r.id);
        set({
          pending: unsaved.size,
          error: unsaved.size ? 'Some runs are not saved. Retry before closing the app.' : null,
        });
      } catch {
        set({
          error: 'Could not save run history. Retry before closing the app.',
          pending: unsaved.size,
        });
      }
    };
    return {
      runs: [],
      latestId: null,
      busy: false,
      error: null,
      pending: 0,
      save: (r) => {
        unsaved.set(r.id, r);
        set({
          latestId: r.id,
          pending: unsaved.size,
          runs: [r, ...get().runs.filter((x) => x.id !== r.id)].sort(
            (a, b) => b.createdAt - a.createdAt,
          ),
        });
        void enqueue(() => persist(r));
      },
      load: () =>
        enqueue(async () => {
          set({ busy: true });
          try {
            const saved = await repo.list();
            const merged = new Map(saved.map((r) => [r.id, r]));
            for (const r of unsaved.values()) merged.set(r.id, r);
            set({
              runs: [...merged.values()].sort((a, b) => b.createdAt - a.createdAt),
              error: unsaved.size ? 'Some runs are not saved. Retry before closing the app.' : null,
            });
          } catch {
            set({ error: 'Could not read run history. Try again.' });
          } finally {
            set({ busy: false });
          }
        }),
      retry: () =>
        enqueue(async () => {
          for (const r of [...unsaved.values()]) await persist(r);
        }),
      remove: async (id) => {
        let ok = false;
        await enqueue(async () => {
          try {
            await repo.remove(id);
            unsaved.delete(id);
            set({
              runs: get().runs.filter((r) => r.id !== id),
              pending: unsaved.size,
              error: null,
            });
            ok = true;
          } catch {
            set({ error: 'Could not delete the run. Try again.' });
          }
        });
        return ok;
      },
      flush: () => queue,
      clearMemory: () => {
        unsaved.clear();
        set({ runs: [], latestId: null, pending: 0, error: null });
      },
    };
  });
}
export const useRunHistoryStore = createRunHistoryStore({
  list: async () => listRuns(await getDatabase()),
  save: async (r) => saveRun(await getDatabase(), r),
  remove: async (id) => deleteRun(await getDatabase(), id),
});
