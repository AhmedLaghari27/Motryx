import { COUNTDOWN_MS } from '@/core/performance/arming';
import { readyBlockers } from '@/core/performance/machine';
import { getTest } from '@/core/performance/tests';
import { LocationError, type GpsSample, type LocationSource } from '@/core/gps/types';
import { createGpsStore } from '@/state/gps.store';
import { createPerformanceStore } from '@/state/performance.store';

jest.mock('@/core/gps/expoLocationSource', () => ({ ExpoLocationSource: class {} }));

const T0 = 1_700_000_000_000;
const STANDING = getTest('0-100kmh')!;

class FakeSource implements LocationSource {
  onSample: ((s: GpsSample) => void) | null = null;
  onError: ((e: LocationError) => void) | null = null;
  precise = true;
  async start(onSample: (s: GpsSample) => void, onError: (e: LocationError) => void) {
    this.onSample = onSample;
    this.onError = onError;
    return { precise: this.precise };
  }
  stop() {
    this.onSample = null;
  }
}

async function setup() {
  let now = T0;
  const source = new FakeSource();
  const gps = createGpsStore({ source, now: () => now, tickMs: 500 });
  const perf = createPerformanceStore({ gps, now: () => now, tickMs: 100 });
  await gps.getState().start('test');
  let n = 0;
  let lastT = T0 - 1000;
  /** A fresh fix, standing still unless said otherwise. */
  const fix = (speedMps = 0, accuracyM = 3) => {
    n += 1;
    now = Math.max(now, lastT + 1000);
    lastT = now;
    source.onSample?.({ t: now, lat: 10, lon: 20 + n * 1e-9, speedMps, accuracyM });
  };
  const advance = (ms: number) => {
    now += ms;
    jest.advanceTimersByTime(ms);
  };
  /** One second passes and a fix arrives, as it does in a real car. */
  const second = () => {
    advance(1000);
    fix();
  };
  return { source, gps, perf, fix, advance, second };
}

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

describe('performance store', () => {
  it('walks from choosing a test to the countdown and the start', async () => {
    const { perf, fix, advance, second } = await setup();
    fix();
    perf.getState().select(STANDING);
    expect(perf.getState().run.phase).toBe('ready');
    expect(readyBlockers(perf.getState().run)).toContain('safety');

    perf.getState().setSafetyAck(true);
    fix();
    fix();
    expect(readyBlockers(perf.getState().run)).toEqual([]);

    perf.getState().arm();
    expect(perf.getState().run.phase).toBe('countdown');
    second();
    second();
    advance(900);
    expect(perf.getState().run.phase).toBe('countdown');
    advance(100);
    expect(perf.getState().run).toMatchObject({ phase: 'measuring' });
    perf.getState().cancel();
  });

  it('does not arm until every condition holds', async () => {
    const { perf, fix } = await setup();
    perf.getState().select(STANDING);
    perf.getState().arm();
    expect(perf.getState().run.phase).toBe('ready'); // no confirmation, no fix
    perf.getState().setSafetyAck(true);
    fix();
    perf.getState().arm();
    expect(perf.getState().run.phase).toBe('ready'); // not a steady stop yet
    fix();
    fix();
    perf.getState().arm();
    expect(perf.getState().run.phase).toBe('countdown');
    perf.getState().cancel();
  });

  it('cancels the countdown if the car moves, and stops the clock', async () => {
    const { perf, fix, advance } = await setup();
    fix();
    perf.getState().select(STANDING);
    perf.getState().setSafetyAck(true);
    fix();
    fix();
    perf.getState().arm();
    fix(5); // 18 km/h before the start
    expect(perf.getState().run).toMatchObject({ phase: 'cancelled', reason: 'moved' });
    advance(COUNTDOWN_MS * 2);
    expect(perf.getState().run.phase).toBe('cancelled'); // the timer is gone
  });

  it('cancels the countdown on a poor GPS grade', async () => {
    const { perf, fix } = await setup();
    fix();
    perf.getState().select(STANDING);
    perf.getState().setSafetyAck(true);
    fix();
    fix();
    perf.getState().arm();
    fix(0, 15); // poor accuracy lowers the recent average
    fix(0, 19);
    fix(0, 19);
    expect(perf.getState().run).toMatchObject({ phase: 'cancelled', reason: 'gps' });
  });

  it('cancels the countdown when the signal goes quiet', async () => {
    const { perf, fix, advance } = await setup();
    fix();
    perf.getState().select(STANDING);
    perf.getState().setSafetyAck(true);
    fix();
    fix();
    perf.getState().arm();
    advance(2500); // the GPS tick marks the fix stale before the countdown ends
    expect(perf.getState().run).toMatchObject({ phase: 'cancelled', reason: 'gps' });
  });

  it('turns a lost location mid-run into an invalid run, or a cancel before the start', async () => {
    const { perf, source, fix } = await setup();
    fix();
    perf.getState().select(STANDING);
    perf.getState().setSafetyAck(true);
    fix();
    fix();
    perf.getState().arm();
    source.onError?.(new LocationError('PERMISSION', 'revoked'));
    expect(perf.getState().run).toMatchObject({ phase: 'cancelled', reason: 'permission' });
  });

  it('reports a failed GPS during a run as invalid', async () => {
    const { perf, source, fix, second } = await setup();
    fix();
    perf.getState().select(STANDING);
    perf.getState().setSafetyAck(true);
    fix();
    fix();
    perf.getState().arm();
    second();
    second();
    second();
    expect(perf.getState().run.phase).toBe('measuring');
    source.onError?.(new LocationError('UNAVAILABLE', 'gone'));
    expect(perf.getState().run).toMatchObject({ phase: 'invalid', reason: 'signal-lost' });
  });

  it('can be cancelled with one tap, then reset to the list', async () => {
    const { perf, fix } = await setup();
    fix();
    perf.getState().select(STANDING);
    perf.getState().setSafetyAck(true);
    fix();
    fix();
    perf.getState().arm();
    perf.getState().cancel();
    expect(perf.getState().run).toMatchObject({ phase: 'cancelled', reason: 'user' });
    perf.getState().reset();
    expect(perf.getState().run.phase).toBe('idle');
  });

  it('starts the checklist from the current GPS state when a test is chosen', async () => {
    const { perf, fix } = await setup();
    fix();
    fix();
    fix();
    perf.getState().select(STANDING);
    // one fix counted from the live snapshot, not zero
    expect(readyBlockers(perf.getState().run)).not.toContain('no-fix');
  });
});

it('times a real GPS trace without OBD, automatically finishes and freezes the result', async () => {
  const { perf, gps, fix, advance } = await setup();
  perf.setState({ run: { phase: 'measuring', test: STANDING, goAt: T0 } });
  fix();
  advance(1000);
  fix(10);
  advance(1000);
  fix(20);
  advance(1000);
  fix(30);
  const result = perf.getState().run;
  expect(result.phase).toBe('completed');
  if (result.phase !== 'completed') throw Error('run did not finish');
  expect(result.measurement.elapsedMs).toBeCloseTo(2750);
  expect(result.measurement.coarse).toBe(true);
  advance(1000);
  fix(35);
  expect(perf.getState().run).toBe(result);
  gps.getState().stop('test');
});

it('rejects delayed sensor fixes even when they arrived just now', async () => {
  const { perf, source, advance } = await setup();
  advance(10_000);
  perf.setState({ run: { phase: 'measuring', test: STANDING, goAt: T0 + 10_000 } });
  source.onSample?.({ t: T0, lat: 10, lon: 20, speedMps: 0, accuracyM: 3 });
  expect(perf.getState().run).toMatchObject({ phase: 'invalid', reason: 'signal-lost' });
});
