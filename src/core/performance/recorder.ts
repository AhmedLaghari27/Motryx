import type { GpsSnapshot } from '@/core/gps/types';
import type { RunState } from './machine';
import type { RunResult } from './results';

type Context = {
  id: string;
  vehicleId: string | null;
  vehicleName: string | null;
  appVersion: string;
};
/** Writes at arm and terminal transition only. The arm checkpoint survives process death as an interrupted run. */
export function createRunRecorder(save: (r: RunResult) => void, context: () => Context) {
  let active: RunResult | null = null;
  let initialRejects = 0;
  const rejects = (g: GpsSnapshot) => g.rejected.time + g.rejected.accuracy + g.rejected.jump;
  return (before: RunState, after: RunState, gps: GpsSnapshot, now: number) => {
    if (before.phase !== 'countdown' && after.phase === 'countdown') {
      initialRejects = rejects(gps);
      active = {
        ...context(),
        testId: after.test.id,
        testLabel: after.test.label,
        createdAt: now,
        endedAt: null,
        status: 'invalid',
        reason: 'interrupted',
        elapsedMs: null,
        distanceM: null,
        sampleCount: 0,
        rejectedCount: 0,
        coarse: true,
        interpolated: false,
        worstAccuracyM: null,
        minRateHz: null,
        method: 'gps-v2-raw-1kmh-no-rollout',
      };
      save({ ...active });
    }
    if (!active) return;
    active.worstAccuracyM =
      gps.accuracyM === null
        ? active.worstAccuracyM
        : Math.max(active.worstAccuracyM ?? 0, gps.accuracyM);
    active.minRateHz =
      gps.rateHz === null ? active.minRateHz : Math.min(active.minRateHz ?? Infinity, gps.rateHz);
    if (
      (before.phase === 'countdown' || before.phase === 'measuring') &&
      ['completed', 'cancelled', 'invalid'].includes(after.phase)
    ) {
      if (after.phase !== 'completed' && after.phase !== 'cancelled' && after.phase !== 'invalid')
        return;
      const m =
        after.phase === 'completed'
          ? after.measurement
          : before.phase === 'measuring'
            ? before.measurement
            : null;
      save({
        ...active,
        status: after.phase,
        reason: after.phase === 'completed' ? null : after.reason,
        endedAt: now,
        elapsedMs: m?.startedAt != null ? m.elapsedMs : null,
        distanceM: m?.startedAt != null ? m.distanceM : null,
        sampleCount: m?.samples ?? 0,
        rejectedCount: Math.max(0, rejects(gps) - initialRejects),
        coarse:
          (m?.coarse ?? true) ||
          active.minRateHz === null ||
          active.minRateHz < 2 ||
          active.worstAccuracyM === null ||
          active.worstAccuracyM > 5 ||
          rejects(gps) > initialRejects,
        interpolated: m?.interpolated ?? false,
      });
      active = null;
    }
  };
}
