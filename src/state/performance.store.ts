import { create } from 'zustand';
import type { StoreApi, UseBoundStore } from 'zustand';
import type { GpsInput } from '@/core/performance/arming';
import { IDLE, reduce, type RunEvent, type RunState } from '@/core/performance/machine';
import type { TestDef } from '@/core/performance/tests';
import { useGpsStore, type GpsStore } from './gps.store';

export type PerformanceStore = {
  run: RunState;
  select: (test: TestDef) => void;
  setSafetyAck: (value: boolean) => void;
  /** Call when the hold gesture completes. Does nothing unless every condition holds. */
  arm: () => void;
  cancel: () => void;
  reset: () => void;
};

type Deps = { gps: UseBoundStore<StoreApi<GpsStore>>; now: () => number; tickMs?: number };

const toInput = (s: GpsStore['snapshot']): GpsInput => ({
  freshness: s.freshness,
  quality: s.quality,
  approximate: s.approximate,
  speedKmh: s.speedKmh,
  samples: s.samples,
});

/**
 * Drives the run state machine from the GPS store and a clock. The machine itself is pure; this
 * only feeds it events: GPS updates, countdown ticks, and what the person does.
 */
export function createPerformanceStore({ gps, now, tickMs = 100 }: Deps) {
  let timer: ReturnType<typeof setInterval> | null = null;

  const store = create<PerformanceStore>((set, get) => {
    const stopTimer = () => {
      if (timer) clearInterval(timer);
      timer = null;
    };

    const send = (event: RunEvent) => {
      const before = get().run;
      const after = reduce(before, event);
      if (after !== before) set({ run: after });
      if (after.phase === 'countdown' && !timer) {
        timer = setInterval(() => send({ type: 'TICK', now: now() }), tickMs);
      } else if (after.phase !== 'countdown') {
        stopTimer();
      }
    };

    // GPS events only matter once a test has been chosen.
    gps.subscribe((state, prev) => {
      if (get().run.phase === 'idle') return;
      if (state.status === 'error' && prev.status !== 'error') {
        send(state.problem === 'PERMISSION' ? { type: 'PERMISSION_LOST' } : { type: 'GPS_LOST' });
        return;
      }
      if (state.status === 'running' && state.snapshot !== prev.snapshot) {
        send({ type: 'GPS', gps: toInput(state.snapshot) });
      }
    });

    return {
      run: IDLE,
      select: (test) => {
        send({ type: 'SELECT', test });
        // Start from what GPS says now, so the checklist is right straight away.
        const g = gps.getState();
        if (g.status === 'running') send({ type: 'GPS', gps: toInput(g.snapshot) });
      },
      setSafetyAck: (value) => send({ type: 'ACK_SAFETY', value }),
      arm: () => send({ type: 'ARM', now: now() }),
      cancel: () => send({ type: 'CANCEL' }),
      reset: () => send({ type: 'RESET' }),
    };
  });

  return store;
}

export const usePerformanceStore = createPerformanceStore({ gps: useGpsStore, now: Date.now });
