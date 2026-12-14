import { create } from 'zustand';
import { ExpoLocationSource } from '@/core/gps/expoLocationSource';
import { GpsTracker } from '@/core/gps/GpsTracker';
import { LocationError, type GpsSnapshot, type LocationErrorCode, type LocationSource } from '@/core/gps/types';

export type GpsStatus = 'idle' | 'starting' | 'running' | 'error';

export type GpsStore = {
  status: GpsStatus;
  problem: LocationErrorCode | null;
  snapshot: GpsSnapshot;
  /**
   * Several screens can need GPS at once, and screen focus changes can run in either order, so
   * tracking is counted by owner: it starts for the first owner and stops when the last one lets go.
   */
  start: (owner?: string) => Promise<void>;
  stop: (owner?: string) => void;
  /** Starts a new trip: maximum speed, distance and counts. */
  resetTrip: () => void;
};

type Deps = { source: LocationSource; now: () => number; tickMs?: number };

/** The GPS store, built from its parts so tests can give it a fake location source and clock. */
export function createGpsStore({ source, now, tickMs = 500 }: Deps) {
  const tracker = new GpsTracker();
  let timer: ReturnType<typeof setInterval> | null = null;
  let session = 0;
  const owners = new Set<string>();

  return create<GpsStore>((set, get) => {
    const refresh = () => set({ snapshot: tracker.snapshot(now()) });
    const stopTimer = () => {
      if (timer) clearInterval(timer);
      timer = null;
    };

    return {
      status: 'idle',
      problem: null,
      snapshot: tracker.snapshot(now()),

      start: async (owner = 'default') => {
        owners.add(owner);
        if (get().status === 'starting' || get().status === 'running') return;
        const mine = ++session;
        tracker.clear();
        set({ status: 'starting', problem: null, snapshot: tracker.snapshot(now()) });
        try {
          const { precise } = await source.start(
            (sample) => {
              if (mine !== session) return;
              tracker.push(sample, now());
              refresh();
            },
            (error) => {
              if (mine !== session) return;
              session += 1;
              stopTimer();
              source.stop();
              tracker.clear();
              set({ status: 'error', problem: error.code, snapshot: tracker.snapshot(now()) });
            },
          );
          if (mine !== session) return; // stopped while starting
          tracker.setApproximate(!precise);
          set({ status: 'running' });
          refresh();
          stopTimer();
          // A steady tick keeps "stale" and "lost" honest when no fixes arrive at all.
          timer = setInterval(refresh, tickMs);
        } catch (error) {
          if (mine !== session) return;
          source.stop();
          set({ status: 'error', problem: error instanceof LocationError ? error.code : 'UNAVAILABLE' });
        }
      },

      stop: (owner = 'default') => {
        owners.delete(owner);
        if (owners.size > 0) return;
        session += 1;
        stopTimer();
        source.stop();
        tracker.clear();
        set({ status: 'idle', problem: null, snapshot: tracker.snapshot(now()) });
      },

      resetTrip: () => {
        tracker.reset();
        refresh();
      },
    };
  });
}

export const useGpsStore = createGpsStore({ source: new ExpoLocationSource(), now: Date.now });
