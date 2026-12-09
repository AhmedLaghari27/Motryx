import type { TestDef } from './tests';

/** Accepted GPS fix; t is the sensor timestamp, never the UI/arrival clock. */
export type TimingFix = {
  t: number;
  speedKmh: number;
  distanceM: number;
  samples: number;
  rejected: number;
  fair: boolean;
  rateHz: number | null;
};
export type Measurement = {
  previous: TimingFix | null;
  startedAt: number | null;
  originM: number;
  elapsedMs: number;
  distanceM: number;
  speedKmh: number | null;
  samples: number;
  coarse: boolean;
  interpolated: boolean;
  finished: boolean;
};
export const emptyMeasurement = (): Measurement => ({
  previous: null,
  startedAt: null,
  originM: 0,
  elapsedMs: 0,
  distanceM: 0,
  speedKmh: null,
  samples: 0,
  coarse: false,
  interpolated: false,
  finished: false,
});
const fraction = (a: number, b: number, target: number) =>
  Math.max(0, Math.min(1, (target - a) / (b - a)));

/** Crossing math is independent of React, OBD, timers and platform location APIs. */
export function measure(
  m: Measurement,
  test: TestDef,
  fix: TimingFix,
  earliestAt = -Infinity,
): Measurement {
  if (m.finished || (m.previous && fix.t <= m.previous.t)) return m;
  const prev = m.previous;
  const gap = prev ? fix.t - prev.t : 0;
  const canInterpolate = prev !== null && gap <= 1500 && fix.rejected === prev.rejected;
  let next = {
    ...m,
    previous: fix,
    speedKmh: fix.speedKmh,
    samples: m.samples + 1,
    coarse:
      m.coarse ||
      fix.fair ||
      fix.rateHz === null ||
      fix.rateHz < 2 ||
      (prev !== null && (!canInterpolate || fix.distanceM < prev.distanceM)),
  };
  if (!prev) return next;
  if (next.startedAt === null) {
    const threshold =
      test.kind === 'distance' || (test.kind === 'speed-range' && test.fromKmh === 0)
        ? 1
        : test.fromKmh;
    const crossed =
      test.kind === 'brake'
        ? prev.speedKmh >= threshold && fix.speedKmh < threshold
        : prev.speedKmh <= threshold && fix.speedKmh > threshold;
    if (!crossed) return next;
    const f = Math.max(
      canInterpolate ? fraction(prev.speedKmh, fix.speedKmh, threshold) : 1,
      Math.min(1, Math.max(0, (earliestAt - prev.t) / gap)),
    );
    next = {
      ...next,
      startedAt: prev.t + f * gap,
      originM: prev.distanceM + f * (fix.distanceM - prev.distanceM),
      interpolated: canInterpolate,
    };
  }
  const startedAt = next.startedAt!;
  next.elapsedMs = Math.max(0, fix.t - startedAt);
  next.distanceM = Math.max(0, fix.distanceM - next.originM);
  let finishFraction: number | null = null;
  if (test.kind === 'distance' && next.distanceM >= test.meters) {
    finishFraction = fraction(prev.distanceM, fix.distanceM, next.originM + test.meters);
  } else if (test.kind === 'speed-range' && fix.speedKmh >= test.toKmh) {
    finishFraction = fraction(prev.speedKmh, fix.speedKmh, test.toKmh);
  } else if (test.kind === 'brake' && fix.speedKmh <= 1) {
    // GPS zero is noisy: braking ends at the same 1 km/h stationary threshold as launch.
    finishFraction = fraction(prev.speedKmh, fix.speedKmh, 1);
  }
  if (finishFraction !== null) {
    const f = canInterpolate ? finishFraction : 1;
    next = {
      ...next,
      finished: true,
      elapsedMs: Math.max(0, prev.t + f * gap - startedAt),
      distanceM: Math.max(0, prev.distanceM + f * (fix.distanceM - prev.distanceM) - next.originM),
      interpolated: next.interpolated || canInterpolate,
    };
  }
  return next;
}
