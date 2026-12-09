import { armBlockers, COUNTDOWN_MS, STOPPED_FIXES, type GpsInput } from '@/core/performance/arming';
import {
  IDLE,
  countdownSeconds,
  readyBlockers,
  reduce,
  type RunEvent,
  type RunState,
} from '@/core/performance/machine';
import { blockerText } from '@/core/performance/copy';
import { getTest } from '@/core/performance/tests';

const STANDING = getTest('0-100kmh')!;
const ROLLING = getTest('100-200kmh')!;
const BRAKE = getTest('100-0kmh')!;

let samples = 0;
const gps = (over: Partial<GpsInput> = {}): GpsInput => ({
  freshness: 'live',
  quality: 'good',
  approximate: false,
  speedKmh: 0,
  samples: (samples += 1),
  ...over,
});

const run = (state: RunState, ...events: RunEvent[]) => events.reduce(reduce, state);
const stoppedFix = (): RunEvent => ({ type: 'GPS', gps: gps() });

/** Ready to arm: confirmed, and a steady stop. */
const readyToArm = (test = STANDING): RunState =>
  run(
    IDLE,
    { type: 'SELECT', test },
    { type: 'ACK_SAFETY', value: true },
    stoppedFix(),
    stoppedFix(),
    stoppedFix(),
  );

describe('arming rules', () => {
  const input = { test: STANDING, safetyAck: true, gps: gps(), stoppedFixes: STOPPED_FIXES };

  it('allows a confirmed, steady stop with good GPS', () => {
    expect(armBlockers(input)).toEqual([]);
    expect(armBlockers({ ...input, gps: gps({ quality: 'fair' }) })).toEqual([]);
  });

  it('names what is missing', () => {
    expect(armBlockers({ ...input, safetyAck: false })).toEqual(['safety']);
    expect(armBlockers({ ...input, gps: null })).toEqual(['no-fix']);
    expect(armBlockers({ ...input, gps: gps({ freshness: 'stale' }) })).toEqual(['no-fix']);
    expect(armBlockers({ ...input, gps: gps({ quality: 'poor' }) })).toEqual(['quality']);
    expect(armBlockers({ ...input, gps: gps({ quality: 'none' }) })).toEqual(['quality']);
    expect(armBlockers({ ...input, gps: gps({ approximate: true, quality: 'poor' }) })).toEqual([
      'approximate',
    ]);
    expect(armBlockers({ ...input, stoppedFixes: STOPPED_FIXES - 1 })).toEqual(['not-stopped']);
  });

  it('needs a stop for standing starts only', () => {
    const moving = gps({ speedKmh: 120 });
    expect(armBlockers({ test: BRAKE, safetyAck: true, gps: moving, stoppedFixes: 0 })).toEqual([]);
    expect(
      armBlockers({ test: ROLLING, safetyAck: true, gps: gps({ speedKmh: 40 }), stoppedFixes: 0 }),
    ).toEqual([]);
  });

  it('keeps a rolling start below its start speed', () => {
    expect(
      armBlockers({ test: ROLLING, safetyAck: true, gps: gps({ speedKmh: 100 }), stoppedFixes: 0 }),
    ).toEqual(['too-fast']);
    expect(
      armBlockers({
        test: ROLLING,
        safetyAck: true,
        gps: gps({ speedKmh: null }),
        stoppedFixes: 0,
      }),
    ).toEqual(['too-fast']);
  });

  it('words every blocker', () => {
    for (const b of [
      'safety',
      'no-fix',
      'quality',
      'approximate',
      'not-stopped',
      'too-fast',
    ] as const) {
      expect(blockerText(b, ROLLING, 1).length).toBeGreaterThan(10);
    }
    expect(blockerText('not-stopped', STANDING, 2)).toMatch(/2 of 3/);
    expect(blockerText('too-fast', ROLLING, 0)).toMatch(/100 km\/h/);
  });
});

describe('choosing a test', () => {
  it('moves from idle to ready with the confirmation off', () => {
    const s = run(IDLE, { type: 'SELECT', test: STANDING });
    expect(s).toMatchObject({ phase: 'ready', test: STANDING, safetyAck: false });
  });

  it('asks for the confirmation again on every selection', () => {
    const confirmed = run(
      IDLE,
      { type: 'SELECT', test: STANDING },
      { type: 'ACK_SAFETY', value: true },
    );
    expect(confirmed).toMatchObject({ safetyAck: true });
    expect(run(confirmed, { type: 'SELECT', test: ROLLING })).toMatchObject({
      safetyAck: false,
      test: ROLLING,
    });
  });

  it('leaving a test returns to the list', () => {
    expect(run(run(IDLE, { type: 'SELECT', test: STANDING }), { type: 'CANCEL' })).toEqual(IDLE);
  });

  it('ignores selecting while counting down or measuring', () => {
    const counting = run(readyToArm(), { type: 'ARM', now: 1000 });
    expect(run(counting, { type: 'SELECT', test: ROLLING })).toBe(counting);
    const measuring = run(counting, { type: 'TICK', now: 1000 + COUNTDOWN_MS });
    expect(run(measuring, { type: 'SELECT', test: ROLLING })).toBe(measuring);
  });
});

describe('arming', () => {
  it('does not arm without the confirmation, a steady stop or good GPS', () => {
    const noAck = run(
      IDLE,
      { type: 'SELECT', test: STANDING },
      stoppedFix(),
      stoppedFix(),
      stoppedFix(),
    );
    expect(run(noAck, { type: 'ARM', now: 0 })).toBe(noAck);

    const notStopped = run(
      IDLE,
      { type: 'SELECT', test: STANDING },
      { type: 'ACK_SAFETY', value: true },
      stoppedFix(),
    );
    expect(run(notStopped, { type: 'ARM', now: 0 })).toBe(notStopped);

    const poor = run(readyToArm(), { type: 'GPS', gps: gps({ quality: 'poor' }) });
    expect(readyBlockers(poor)).toEqual(['quality']);
    expect(run(poor, { type: 'ARM', now: 0 })).toBe(poor);
  });

  it('ignores ARM outside the ready state', () => {
    expect(run(IDLE, { type: 'ARM', now: 0 })).toBe(IDLE);
  });

  it('counts a stop only from new live fixes, and any movement starts the count again', () => {
    let s = run(IDLE, { type: 'SELECT', test: STANDING });
    const fix = gps();
    s = run(s, { type: 'GPS', gps: fix }, { type: 'GPS', gps: fix }, { type: 'GPS', gps: fix }); // same fix again
    expect(s).toMatchObject({ stoppedFixes: 1 });
    s = run(s, stoppedFix(), stoppedFix(), stoppedFix(), stoppedFix());
    expect(s).toMatchObject({ stoppedFixes: STOPPED_FIXES });
    s = run(s, { type: 'GPS', gps: gps({ speedKmh: 5 }) });
    expect(s).toMatchObject({ stoppedFixes: 0 });
    s = run(s, stoppedFix(), stoppedFix(), { type: 'GPS', gps: gps({ freshness: 'stale' }) });
    expect(s).toMatchObject({ stoppedFixes: 0 });
  });
});

describe('countdown', () => {
  it('counts 3, 2, 1 and then starts the run', () => {
    const counting = run(readyToArm(), { type: 'ARM', now: 10_000 });
    expect(counting).toMatchObject({ phase: 'countdown', endsAt: 10_000 + COUNTDOWN_MS });
    expect(countdownSeconds(counting, 10_000)).toBe(3);
    expect(countdownSeconds(counting, 10_001)).toBe(3);
    expect(countdownSeconds(counting, 11_001)).toBe(2);
    expect(countdownSeconds(counting, 12_500)).toBe(1);
    expect(countdownSeconds(counting, 14_000)).toBe(1);
    expect(countdownSeconds(IDLE, 0)).toBeNull();

    expect(run(counting, { type: 'TICK', now: 12_999 })).toBe(counting);
    expect(run(counting, { type: 'TICK', now: 13_000 })).toMatchObject({
      phase: 'measuring',
      test: STANDING,
      goAt: 13_000,
    });
  });

  it('is cancelled in one step by the person', () => {
    const counting = run(readyToArm(), { type: 'ARM', now: 0 });
    expect(run(counting, { type: 'CANCEL' })).toEqual({
      phase: 'cancelled',
      test: STANDING,
      reason: 'user',
    });
  });

  it('is cancelled if GPS gets worse, the signal drops, or location is turned off', () => {
    const counting = run(readyToArm(), { type: 'ARM', now: 0 });
    for (const bad of [
      gps({ quality: 'poor' }),
      gps({ freshness: 'stale' }),
      gps({ freshness: 'lost', quality: 'none' }),
      gps({ approximate: true, quality: 'poor' }),
    ]) {
      expect(run(counting, { type: 'GPS', gps: bad })).toMatchObject({
        phase: 'cancelled',
        reason: 'gps',
      });
    }
    expect(run(counting, { type: 'GPS_LOST' })).toMatchObject({
      phase: 'cancelled',
      reason: 'gps',
    });
    expect(run(counting, { type: 'PERMISSION_LOST' })).toMatchObject({
      phase: 'cancelled',
      reason: 'permission',
    });
  });

  it('is cancelled if the car moves before the start', () => {
    const counting = run(readyToArm(), { type: 'ARM', now: 0 });
    expect(run(counting, { type: 'GPS', gps: gps({ speedKmh: 8 }) })).toMatchObject({
      phase: 'cancelled',
      reason: 'moved',
    });
  });

  it('carries on while GPS stays good and the car stays still', () => {
    const counting = run(readyToArm(), { type: 'ARM', now: 0 });
    expect(run(counting, stoppedFix())).toMatchObject({ phase: 'countdown' });
  });
});

describe('measuring', () => {
  const measuring = (): RunState =>
    run(readyToArm(), { type: 'ARM', now: 0 }, { type: 'TICK', now: COUNTDOWN_MS });

  it('goes invalid, not cancelled, when something fails mid-run', () => {
    expect(run(measuring(), { type: 'GPS_LOST' })).toMatchObject({
      phase: 'invalid',
      reason: 'signal-lost',
    });
    expect(
      run(measuring(), { type: 'GPS', gps: gps({ freshness: 'lost', quality: 'none' }) }),
    ).toMatchObject({
      phase: 'invalid',
      reason: 'signal-lost',
    });
    expect(run(measuring(), { type: 'GPS', gps: gps({ quality: 'poor' }) })).toMatchObject({
      phase: 'invalid',
      reason: 'low-quality',
    });
    expect(run(measuring(), { type: 'PERMISSION_LOST' })).toMatchObject({
      phase: 'invalid',
      reason: 'permission-revoked',
    });
  });

  it('keeps going on good fixes, and can be stopped with one tap', () => {
    const s = measuring();
    expect(run(s, { type: 'GPS', gps: gps({ speedKmh: 60 }) })).toBe(s);
    expect(run(s, { type: 'CANCEL' })).toMatchObject({ phase: 'cancelled', reason: 'user' });
  });

  it('cannot be reset away while running', () => {
    const s = measuring();
    expect(run(s, { type: 'RESET' })).toBe(s);
  });
});

describe('after a run ends', () => {
  it('can go back to the list, or pick a test again', () => {
    const ended = run(readyToArm(), { type: 'ARM', now: 0 }, { type: 'CANCEL' });
    expect(run(ended, { type: 'RESET' })).toEqual(IDLE);
    expect(run(ended, { type: 'SELECT', test: STANDING })).toMatchObject({
      phase: 'ready',
      safetyAck: false,
    });
  });

  it('ignores GPS and loss events when nothing is running', () => {
    expect(
      run(IDLE, { type: 'GPS', gps: gps() }, { type: 'GPS_LOST' }, { type: 'PERMISSION_LOST' }),
    ).toBe(IDLE);
  });

  it('keeps the readiness checklist honest when GPS is lost before arming', () => {
    const lost = run(readyToArm(), { type: 'GPS_LOST' });
    expect(readyBlockers(lost)).toContain('no-fix');
    expect(lost).toMatchObject({ phase: 'ready', stoppedFixes: 0 });
  });
});
