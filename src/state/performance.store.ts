import { createRunRecorder } from '@/core/performance/recorder';
import { useRunHistoryStore } from './runHistory.store';
import { useVehicleStore } from './vehicle.store';
import { APP_VERSION } from '@/features/settings/appInfo';
import { newId } from '@/utils/id';
import type { TimingFix } from '@/core/performance/measurement';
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
  interrupt: () => void;
};

type Deps = {
  gps: UseBoundStore<StoreApi<GpsStore>>;
  now: () => number;
  tickMs?: number;
  onTransition?: ReturnType<typeof createRunRecorder>;
};

const toInput = (s: GpsStore['snapshot']): GpsInput => ({
  freshness: s.freshness,
  quality: s.quality,
  approximate: s.approximate,
  speedKmh: s.speedKmh,
  samples: s.samples,
});

const toFix = (s: GpsStore['snapshot']): TimingFix | null =>
  s.sampleAt == null || s.speedKmh === null
    ? null
    : {
        t: s.sampleAt,
        speedKmh: s.speedKmh,
        distanceM: s.distanceM,
        samples: s.samples,
        rejected: s.rejected.time + s.rejected.accuracy + s.rejected.jump,
        fair: s.quality !== 'good',
        rateHz: s.rateHz,
      };

/**
 * Drives the run state machine from the GPS store and a clock. The machine itself is pure; this
 * only feeds it events: GPS updates, countdown ticks, and what the person does.
 */
export function createPerformanceStore({ gps, now, tickMs = 100, onTransition }: Deps) {
  let timer: ReturnType<typeof setInterval> | null = null;

  const store = create<PerformanceStore>((set, get) => {
    const stopTimer = () => {
      if (timer) clearInterval(timer);
      timer = null;
    };

    const send = (event: RunEvent) => {
      const before = get().run;
      let after = reduce(before, event);
      if (before.phase === 'countdown' && after.phase === 'measuring') {
        const g = gps.getState();
        const fix = toFix(g.snapshot);
        if (g.status !== 'running' || g.snapshot.freshness !== 'live') {
          after = reduce(after, { type: 'GPS_LOST' });
        } else if (fix) {
          after = reduce(after, { type: 'FIX', fix });
        }
      }
      onTransition?.(before, after, gps.getState().snapshot, now());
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
      if (state.status === 'idle' && prev.status !== 'idle') send({ type: 'GPS_LOST' });
      if (state.status === 'running' && state.snapshot !== prev.snapshot) {
        if (get().run.phase === 'measuring' && state.snapshot.sampleAt != null && now() - state.snapshot.sampleAt > 2000) {
          send({ type: 'GPS_LOST' });
          return;
        }
        send({ type: 'GPS', gps: toInput(state.snapshot) });
        const s = state.snapshot;
        if (
          get().run.phase === 'measuring' &&
          s.sampleAt != null &&
          s.speedKmh !== null &&
          s.samples !== prev.snapshot.samples
        ) {
          if (
            now() - s.sampleAt > 2000 ||
            s.sampleAt - now() > 1000 ||
            s.approximate ||
            s.accuracyM === null
          ) {
            send({ type: 'GPS_LOST' });
          } else {
            send({
              type: 'FIX',
              fix: {
                t: s.sampleAt,
                speedKmh: s.speedKmh,
                distanceM: s.distanceM,
                samples: s.samples,
                rejected: s.rejected.time + s.rejected.accuracy + s.rejected.jump,
                fair: s.quality !== 'good',
                rateHz: s.rateHz,
              },
            });
          }
        }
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
      interrupt: () => send({ type: 'INTERRUPT' }),
    };
  });

  return store;
}

const record = createRunRecorder(
  (r) => useRunHistoryStore.getState().save(r),
  () => {
    const { activeId, vehicles } = useVehicleStore.getState();
    return {
      id: newId('run'),
      vehicleId: activeId,
      vehicleName: vehicles.find((v) => v.id === activeId)?.nickname ?? null,
      appVersion: APP_VERSION,
    };
  },
);
export const usePerformanceStore = createPerformanceStore({
  gps: useGpsStore,
  now: Date.now,
  onTransition: record,
});
