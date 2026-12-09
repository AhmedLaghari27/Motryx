import { createRunRecorder } from '@/core/performance/recorder';
import { getTest } from '@/core/performance/tests';
import { emptyMeasurement } from '@/core/performance/measurement';
import { GpsTracker } from '@/core/gps/GpsTracker';
import type { RunState } from '@/core/performance/machine';
import type { RunResult } from '@/core/performance/results';
const test = getTest('0-100kmh')!;
const counting: RunState = {
  phase: 'countdown',
  test,
  endsAt: 3000,
  stoppedFixes: 3,
  lastSamples: 3,
  gps: null,
};
const measuring: RunState = {
  phase: 'measuring',
  test,
  goAt: 3000,
  measurement: {
    ...emptyMeasurement(),
    startedAt: 3000,
    elapsedMs: 1000,
    distanceM: 10,
    samples: 3,
  },
};
it('checkpoints an interruption, snapshots the vehicle at arming, and saves a terminal state only once', () => {
  const records: RunResult[] = [];
  let vehicleId = 'v1';
  const record = createRunRecorder(
    (r) => records.push(r),
    () => ({ id: 'r', vehicleId, vehicleName: 'Civic', appVersion: '1' }),
  );
  const gps = new GpsTracker().snapshot(0);
  record({ phase: 'idle' }, counting, gps, 0);
  expect(records[0]).toMatchObject({
    status: 'invalid',
    reason: 'interrupted',
    endedAt: null,
    elapsedMs: null,
  });
  vehicleId = 'v2';
  record(counting, measuring, gps, 3000);
  const finished: RunState = {
    phase: 'completed',
    test,
    measurement: { ...measuring.measurement!, finished: true },
  };
  record(measuring, finished, gps, 4000);
  record(finished, finished, gps, 5000);
  expect(records).toHaveLength(2);
  expect(records[1]).toMatchObject({
    status: 'completed',
    vehicleId: 'v1',
    elapsedMs: 1000,
    sampleCount: 3,
  });
});
it.each(['cancelled', 'invalid'] as const)(
  'preserves partial measurements for %s without changing the status',
  (phase) => {
    const saved = jest.fn();
    const record = createRunRecorder(saved, () => ({
      id: 'r',
      vehicleId: null,
      vehicleName: null,
      appVersion: '1',
    }));
    const gps = new GpsTracker().snapshot(0);
    record({ phase: 'idle' }, counting, gps, 0);
    const ended: RunState =
      phase === 'cancelled'
        ? { phase, test, reason: 'user' }
        : { phase, test, reason: 'signal-lost' };
    record(measuring, ended, gps, 4000);
    expect(saved.mock.calls[1]![0]).toMatchObject({
      status: phase,
      elapsedMs: 1000,
      distanceM: 10,
    });
  },
);
