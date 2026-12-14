import { SessionRecorder, type SessionSink } from '@/core/recording/SessionRecorder';
import { TelemetryStore } from '@/core/telemetry/TelemetryStore';
import type { Reading } from '@/types/telemetry';
import type { EndReason, Sample } from '@/types/session';
import { formatDuration } from '@/utils/duration';

const META = { id: 's1', vehicleId: null, vehicleName: null, adapterName: null, simulated: false };

const rpm = (value: number | null, timestamp: number, status: Reading['status'] = 'live'): Reading => ({
  sensorId: 'engine.rpm',
  value,
  unit: 'rpm',
  status,
  source: 'OBD-II Mode 01',
  timestamp,
});

function setup(over: { maxSamples?: number; failAppend?: boolean } = {}) {
  let clock = 1000;
  const telemetry = new TelemetryStore();
  const saved: Sample[] = [];
  const ends: { reason: EndReason; at: number }[] = [];
  const interest: (number[] | 'cleared')[] = [];
  const sink: SessionSink = {
    create: async () => undefined,
    append: async (_id, samples) => {
      if (over.failAppend) throw new Error('disk full');
      saved.push(...samples);
    },
    finish: async (_id, at, reason) => void ends.push({ reason, at }),
  };
  const recorder = new SessionRecorder({
    telemetry,
    sink,
    now: () => clock,
    flushMs: 100000,
    maxSamples: over.maxSamples,
    setInterest: (pids) => interest.push(pids),
    clearInterest: () => interest.push('cleared'),
  });
  return { recorder, telemetry, saved, ends, interest, tick: (ms: number) => (clock += ms) };
}

describe('SessionRecorder', () => {
  it('saves live numbers as offsets from the start, and polls the sensors meanwhile', async () => {
    const { recorder, telemetry, saved, interest, ends } = setup();
    expect(await recorder.start(META, ['engine.rpm'])).toBe(true);
    expect(interest).toEqual([[0x0c]]);
    telemetry.set(rpm(900, 1250));
    telemetry.set(rpm(950, 1500));
    await recorder.stop();
    expect(saved).toEqual([
      { sensorId: 'engine.rpm', t: 250, value: 900 },
      { sensorId: 'engine.rpm', t: 500, value: 950 },
    ]);
    expect(interest.at(-1)).toBe('cleared');
    expect(ends[0]?.reason).toBe('stopped');
    expect(recorder.getStatus()).toMatchObject({ active: false, samples: 2 });
  });

  it('never saves stale, error or invalid readings, readings from before the start, or duplicates', async () => {
    const { recorder, telemetry, saved } = setup();
    telemetry.set(rpm(800, 900)); // already there before recording
    await recorder.start(META, ['engine.rpm']);
    telemetry.set(rpm(800, 900));
    telemetry.set(rpm(1000, 1100, 'stale'));
    telemetry.set(rpm(null, 1200, 'error'));
    telemetry.set(rpm(NaN, 1201));
    telemetry.set(rpm(Infinity, 1202));
    telemetry.set(rpm(1500, 1300));
    telemetry.set(rpm(1500, 1300)); // same reading announced again
    telemetry.set(rpm(1500, 1300, 'stale')); // it went stale, not a new value
    await recorder.stop();
    expect(saved).toEqual([{ sensorId: 'engine.rpm', t: 300, value: 1500 }]);
  });

  it('will not start twice or with nothing to record', async () => {
    const { recorder } = setup();
    expect(await recorder.start(META, [])).toBe(false);
    expect(await recorder.start(META, ['not.a.sensor'])).toBe(false);
    expect(await recorder.start(META, ['engine.rpm'])).toBe(true);
    expect(await recorder.start({ ...META, id: 's2' }, ['engine.rpm'])).toBe(false);
    await recorder.stop();
  });

  it('records nothing after stopping', async () => {
    const { recorder, telemetry, saved } = setup();
    await recorder.start(META, ['engine.rpm']);
    await recorder.stop();
    telemetry.set(rpm(900, 2000));
    expect(saved).toEqual([]);
  });

  it('stops itself at the size limit', async () => {
    const { recorder, telemetry, saved, ends } = setup({ maxSamples: 3 });
    await recorder.start(META, ['engine.rpm']);
    for (let i = 0; i < 5; i++) telemetry.set(rpm(900 + i, 1100 + i * 10));
    await recorder.stop();
    expect(saved).toHaveLength(3);
    expect(ends).toHaveLength(1);
    expect(ends[0]?.reason).toBe('limit');
  });

  it('stops and says so when saving fails', async () => {
    const { recorder, telemetry, ends } = setup({ failAppend: true });
    await recorder.start(META, ['engine.rpm']);
    telemetry.set(rpm(900, 1100));
    await recorder.stop();
    expect(recorder.getStatus().error).toMatch(/failed/);
    expect(ends[0]?.reason).toBe('error');
  });
});

describe('formatDuration', () => {
  it('shows minutes and seconds, and hours when needed', () => {
    expect([0, 999, 65_000, 3_725_000, -5].map(formatDuration)).toEqual(['0:00', '0:00', '1:05', '1:02:05', '0:00']);
  });
});

it('waits for creation when stopped during start and never installs listeners afterwards', async () => {
 let created!: () => void;
 const gate = new Promise<void>(resolve => { created = resolve; });
 const telemetry = new TelemetryStore();
 const subscribe = jest.spyOn(telemetry, 'subscribe');
 const finish = jest.fn(async () => undefined);
 const setInterest = jest.fn();
 const recorder = new SessionRecorder({ telemetry, setInterest, clearInterest: jest.fn(), sink: { create: () => gate, append: jest.fn(), finish } });
 const starting = recorder.start(META, ['engine.rpm']);
 const stopping = recorder.stop();
 expect(finish).not.toHaveBeenCalled();
 created();
 expect(await starting).toBe(false);
 await stopping;
 expect(finish).toHaveBeenCalledTimes(1);
 expect(subscribe).not.toHaveBeenCalled();
 expect(setInterest).not.toHaveBeenCalled();
});
