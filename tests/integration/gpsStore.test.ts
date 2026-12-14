import { createGpsStore } from '@/state/gps.store';
import { LocationError, type GpsSample, type LocationSource } from '@/core/gps/types';

jest.mock('@/core/gps/expoLocationSource', () => ({ ExpoLocationSource: class {} }));

const T0 = 1_700_000_000_000;

class FakeSource implements LocationSource {
  onSample: ((s: GpsSample) => void) | null = null;
  onError: ((e: LocationError) => void) | null = null;
  startError: LocationError | null = null;
  precise = true;
  stops = 0;
  hold: (() => void) | null = null;
  gate: Promise<void> | null = null;

  async start(onSample: (s: GpsSample) => void, onError: (e: LocationError) => void) {
    this.onSample = onSample;
    this.onError = onError;
    if (this.gate) await this.gate;
    if (this.startError) throw this.startError;
    return { precise: this.precise };
  }
  stop() {
    this.stops += 1;
    this.onSample = null;
  }
}

const sample = (seconds: number, speedMps = 10): GpsSample => ({
  t: T0 + seconds * 1000,
  lat: 10 + seconds * 0.0001,
  lon: 20,
  speedMps,
  accuracyM: 3,
});

function setup() {
  let now = T0;
  const source = new FakeSource();
  const store = createGpsStore({ source, now: () => now, tickMs: 500 });
  return { source, store, advance: (ms: number) => (now += ms), tick: () => jest.advanceTimersByTime(500) };
}

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

describe('GPS store', () => {
  it('starts, follows fixes, and goes stale then lost with no new fixes', async () => {
    const { source, store, advance, tick } = setup();
    await store.getState().start();
    expect(store.getState().status).toBe('running');
    expect(store.getState().snapshot.freshness).toBe('none');

    source.onSample?.(sample(0));
    expect(store.getState().snapshot.freshness).toBe('live');
    expect(store.getState().snapshot.speedKmh).toBeCloseTo(36, 5);

    advance(3000);
    tick();
    expect(store.getState().snapshot.freshness).toBe('stale');
    advance(8000);
    tick();
    expect(store.getState().snapshot.freshness).toBe('lost');
    expect(store.getState().snapshot.quality).toBe('none');
    store.getState().stop();
  });

  it('shows approximate location as poor quality', async () => {
    const { source, store } = setup();
    source.precise = false;
    await store.getState().start();
    source.onSample?.(sample(0));
    expect(store.getState().snapshot.approximate).toBe(true);
    expect(store.getState().snapshot.quality).toBe('poor');
    store.getState().stop();
  });

  it('reports why it could not start', async () => {
    const denied = setup();
    denied.source.startError = new LocationError('PERMISSION', 'no');
    await denied.store.getState().start();
    expect(denied.store.getState()).toMatchObject({ status: 'error', problem: 'PERMISSION' });

    const off = setup();
    off.source.startError = new LocationError('SERVICES_OFF', 'off');
    await off.store.getState().start();
    expect(off.store.getState()).toMatchObject({ status: 'error', problem: 'SERVICES_OFF' });

    const odd = setup();
    odd.source.startError = new Error('boom') as LocationError;
    await odd.store.getState().start();
    expect(odd.store.getState()).toMatchObject({ status: 'error', problem: 'UNAVAILABLE' });
  });

  it('can start again after an error', async () => {
    const { source, store } = setup();
    source.startError = new LocationError('SERVICES_OFF', 'off');
    await store.getState().start();
    source.startError = null;
    await store.getState().start();
    expect(store.getState().status).toBe('running');
    store.getState().stop();
  });

  it('stops tracking and forgets everything on stop', async () => {
    const { source, store } = setup();
    await store.getState().start();
    source.onSample?.(sample(0));
    store.getState().stop();
    expect(store.getState().status).toBe('idle');
    expect(store.getState().snapshot.speedKmh).toBeNull();
    expect(source.stops).toBeGreaterThan(0);
  });

  it('ignores a start that finishes after stop', async () => {
    const { source, store } = setup();
    let open!: () => void;
    source.gate = new Promise<void>((resolve) => (open = resolve));
    const starting = store.getState().start();
    store.getState().stop();
    open();
    await starting;
    expect(store.getState().status).toBe('idle');
  });

  it('goes to an error state when location stops mid-run, and stops the source', async () => {
    const { source, store } = setup();
    await store.getState().start();
    const onError = source.onError;
    onError?.(new LocationError('UNAVAILABLE', 'gone'));
    expect(store.getState()).toMatchObject({ status: 'error', problem: 'UNAVAILABLE' });
    expect(source.stops).toBeGreaterThan(0);
  });

  it('resets the trip without losing the current speed', async () => {
    const { source, store } = setup();
    await store.getState().start();
    source.onSample?.(sample(0, 20));
    expect(store.getState().snapshot.maxSpeedKmh).toBeCloseTo(72, 5);
    store.getState().resetTrip();
    expect(store.getState().snapshot.maxSpeedKmh).toBeNull();
    expect(store.getState().snapshot.speedKmh).toBeCloseTo(72, 5);
    store.getState().stop();
  });

  it('does not start twice', async () => {
    const { store } = setup();
    await store.getState().start();
    await store.getState().start();
    expect(store.getState().status).toBe('running');
    store.getState().stop();
  });

  it('keeps tracking until the last screen lets go', async () => {
    const { source, store } = setup();
    await store.getState().start('a');
    await store.getState().start('b');
    store.getState().stop('a');
    expect(store.getState().status).toBe('running');
    store.getState().stop('b');
    expect(store.getState().status).toBe('idle');
    expect(source.stops).toBeGreaterThan(0);
  });

  it('is not stopped by a screen that never started it, or by stopping out of order', async () => {
    const { store } = setup();
    await store.getState().start('perf'); // the next screen opens first
    store.getState().stop('gps'); // the previous screen then leaves
    expect(store.getState().status).toBe('running');
    store.getState().stop('perf');
    expect(store.getState().status).toBe('idle');
  });
});

it('does not revive tracking when start resolves after its error callback', async () => {
 const { source, store } = setup();
 let open!: () => void;
 source.gate = new Promise<void>(resolve => { open = resolve; });
 const starting = store.getState().start();
 const lateSample = source.onSample;
 source.onError?.(new LocationError('UNAVAILABLE', 'failed'));
 open();
 await starting;
 lateSample?.(sample(0));
 expect(store.getState().status).toBe('error');
 expect(store.getState().snapshot.speedKmh).toBeNull();
 expect(jest.getTimerCount()).toBe(0);
 store.getState().stop();
});
