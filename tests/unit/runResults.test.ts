import { comparable, eligible, personalBest, resultSummary } from '@/core/performance/results';
import { result } from '../helpers/runResult';
it('awards personal best only among the same known vehicle, test and good runs', () => {
  const r = result();
  expect(personalBest(r, [r, result({ id: 'other', elapsedMs: 9000 })])).toBe(true);
  expect(personalBest(r, [result({ elapsedMs: 8000 })])).toBe(false);
  expect(personalBest(r, [result({ elapsedMs: 8000, vehicleId: 'v2' })])).toBe(true);
  expect(personalBest(r, [result({ elapsedMs: 8000, testId: '1-4-mile' })])).toBe(true);
  expect(personalBest(r, [result({ elapsedMs: 8000, coarse: true })])).toBe(true);
});
it.each([
  { coarse: true },
  { status: 'invalid' as const },
  { status: 'cancelled' as const },
  { vehicleId: null },
  { elapsedMs: null },
  { rejectedCount: 1 },
])('excludes ineligible run %o', (over) => {
  expect(eligible(result(over))).toBe(false);
  expect(comparable(result(), result(over))).toBe(false);
});
it('shares status and quality without portraying an invalid partial time as a result', () => {
  expect(resultSummary(result())).toContain('Time: 8.5 s');
  const text = resultSummary(result({ status: 'invalid', reason: 'signal-lost' }));
  expect(text).toContain('No valid result');
  expect(text).not.toContain('Time: 8.5 s');
  expect(text).toContain('signal-lost');
  expect(text).toContain('2.0 Hz');
});

it('keeps historical smoothed GPS runs separate from the raw GPS method', () => {
 expect(comparable(result(), result({ method: 'gps-v2-raw-1kmh-no-rollout' }))).toBe(false);
});
