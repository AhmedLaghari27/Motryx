import { emptyMeasurement, measure, type TimingFix } from '@/core/performance/measurement';
import { getTest } from '@/core/performance/tests';
import { reduce, type RunState } from '@/core/performance/machine';
const fix = (
  t: number,
  speedKmh: number,
  distanceM = 0,
  extra: Partial<TimingFix> = {},
): TimingFix => ({
  t,
  speedKmh,
  distanceM,
  samples: t / 500 + 1,
  rejected: 0,
  fair: false,
  rateHz: 2,
  ...extra,
});
const standing = getTest('0-100kmh')!;
function replay(id: string, fixes: TimingFix[]) {
  return fixes.reduce((m, f) => measure(m, getTest(id)!, f), emptyMeasurement());
}
it('starts from motion, not countdown; interpolates both crossings', () => {
  const m = replay('0-100kmh', [fix(0, 0), fix(500, 0), fix(1000, 50, 5), fix(1500, 110, 15)]);
  expect(m.startedAt).toBe(510);
  expect(m.elapsedMs).toBeCloseTo(906.6667, 3);
  expect(m.finished).toBe(true);
  expect(m.coarse).toBe(false);
});
it('waits at zero, ignores duplicate and reversed timestamps', () => {
  const m = replay('0-100kmh', [fix(500, 0), fix(1000, 0)]);
  expect(m.startedAt).toBeNull();
  expect(measure(m, standing, fix(900, 150))).toBe(m);
  expect(measure(m, standing, fix(1000, 150))).toBe(m);
});
it('starts rolling tests at their exact speed threshold', () => {
  const m = replay('100-200kmh', [fix(0, 90), fix(500, 110), fix(1000, 210)]);
  expect(m.startedAt).toBe(250);
  expect(m.elapsedMs).toBe(700);
});
it('finishes each exact distance and does not count distance before launch', () => {
  for (const id of ['1-4-mile', '1-8-mile']) {
    const m = replay(id, [fix(0, 0, 100), fix(1000, 10, 110), fix(2000, 100, 610)]);
    const test = getTest(id)!;
    if (test.kind !== 'distance') throw Error('wrong fixture');
    expect(m.finished).toBe(true);
    expect(m.distanceM).toBeCloseTo(test.meters);
  }
});
it('braking waits for a downward crossing and ends at the stationary threshold', () => {
  const m = replay('100-0kmh', [fix(0, 90), fix(500, 110), fix(1000, 90), fix(1500, 0)]);
  expect(m.startedAt).toBe(750);
  expect(m.finished).toBe(true);
  expect(m.elapsedMs).toBeCloseTo(744.4444, 3);
});
it('does not interpolate over a long gap or a rejected fix', () => {
  for (const extra of [{ rejected: 1 }, {}]) {
    const t = extra.rejected ? 1000 : 4000;
    const m = replay('0-100kmh', [fix(0, 0), fix(500, 10), fix(t, 110, 100, extra)]);
    expect(m.elapsedMs).toBe(t - 50);
    expect(m.coarse).toBe(true);
  }
});
it('flags low sample rate and fair accuracy, freezes completed values', () => {
  const m = replay('0-100kmh', [fix(0, 0), fix(1000, 110, 100, { fair: true, rateHz: 1 })]);
  expect(m.coarse).toBe(true);
  expect(measure(m, standing, fix(2000, 120))).toBe(m);
});
it('clips a launch crossing to the end of the countdown', () => {
  let m = measure(emptyMeasurement(), standing, fix(0, 0), 250);
  m = measure(m, standing, fix(500, 10, 20), 250);
  expect(m.startedAt).toBe(250);
  expect(m.distanceM).toBe(10);
});
it('finishes via samples, preserves terminal states and invalidates interruptions', () => {
  let state: RunState = { phase: 'measuring', test: standing, goAt: 0 };
  state = reduce(state, { type: 'FIX', fix: fix(0, 0) });
  expect(reduce(state, { type: 'INTERRUPT' })).toMatchObject({
    phase: 'invalid',
    reason: 'interrupted',
  });
  expect(reduce(state, { type: 'CANCEL' })).toMatchObject({ phase: 'cancelled' });
  state = reduce(state, { type: 'FIX', fix: fix(1000, 110, 100) });
  expect(state.phase).toBe('completed');
  expect(reduce(state, { type: 'GPS_LOST' })).toBe(state);
  expect(reduce(state, { type: 'CANCEL' })).toBe(state);
});
