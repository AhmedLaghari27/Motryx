import { haversineMeters } from '@/core/gps/geo';
import { GATES } from '@/core/gps/gates';
import { GpsTracker } from '@/core/gps/GpsTracker';
import { gradeQuality } from '@/core/gps/quality';
import type { GpsSample } from '@/core/gps/types';

const M_PER_DEG_LAT = 111_194.9; // metres per degree of latitude on the model sphere
const T0 = 1_700_000_000_000;

/** A fix `metres` north of the origin, `seconds` after T0. */
const fix = (seconds: number, metres: number, over: Partial<GpsSample> = {}): GpsSample => ({
  t: T0 + seconds * 1000,
  lat: 10 + metres / M_PER_DEG_LAT,
  lon: 20,
  speedMps: null,
  accuracyM: 4,
  ...over,
});

describe('haversine', () => {
  it('measures a known distance and zero', () => {
    expect(haversineMeters(10, 20, 10, 20)).toBe(0);
    expect(haversineMeters(0, 0, 1, 0)).toBeCloseTo(M_PER_DEG_LAT, -1);
    expect(haversineMeters(10, 20, 10.001, 20)).toBeCloseTo(111.19, 1);
  });
});

describe('speed source', () => {
  it('prefers Doppler speed and says so', () => {
    const t = new GpsTracker();
    t.push(fix(0, 0, { speedMps: 10 }), T0);
    const s = t.snapshot(T0);
    expect(s.speedKmh).toBeCloseTo(36, 5);
    expect(s.speedSource).toBe('doppler');
  });

  it('derives speed from position and the fixes’ own timestamps when Doppler is missing', () => {
    const t = new GpsTracker();
    t.push(fix(0, 0), T0 + 5000); // arrival times are different on purpose
    t.push(fix(1, 20), T0 + 5100);
    const s = t.snapshot(T0 + 5100);
    expect(s.speedKmh).toBeCloseTo(72, 0); // 20 m in 1 s
    expect(s.speedSource).toBe('derived');
  });

  it('has no speed after a single fix without Doppler', () => {
    const t = new GpsTracker();
    t.push(fix(0, 0), T0);
    expect(t.snapshot(T0).speedKmh).toBeNull();
  });

  it('reports derived displacement without inventing a stationary value', () => {
    const t = new GpsTracker();
    t.push(fix(0, 0, { accuracyM: 8 }), T0);
    t.push(fix(1, 2, { accuracyM: 8 }), T0 + 1000); // 2 m is less than half of 8 m
    expect(t.snapshot(T0 + 1000).speedKmh).toBeCloseTo(7.2, 1);
  });

  it('preserves tiny Doppler speed and leaves negative speed unknown', () => {
    const t = new GpsTracker();
    t.push(fix(0, 0, { speedMps: 0.1 }), T0);
    expect(t.snapshot(T0).speedKmh).toBeCloseTo(0.36, 5);
    const u = new GpsTracker();
    u.push(fix(0, 0, { speedMps: -1 }), T0);
    expect(u.snapshot(T0).speedKmh).toBeNull();
  });
});

describe('rejecting fixes', () => {
  it('rejects out-of-order and repeated timestamps', () => {
    const t = new GpsTracker();
    t.push(fix(5, 0, { speedMps: 5 }), T0);
    expect(t.push(fix(4, 5, { speedMps: 5 }), T0)).toEqual({ accepted: false, reason: 'time' });
    expect(t.push(fix(5, 5, { speedMps: 5 }), T0)).toEqual({ accepted: false, reason: 'time' });
    expect(t.snapshot(T0).rejected.time).toBe(2);
    expect(t.snapshot(T0).samples).toBe(1);
  });

  it('rejects fixes that are too inaccurate, and accepts unknown accuracy', () => {
    const t = new GpsTracker();
    expect(t.push(fix(0, 0, { accuracyM: GATES.maxAccuracyM + 1 }), T0)).toEqual({ accepted: false, reason: 'accuracy' });
    expect(t.push(fix(1, 0, { accuracyM: GATES.maxAccuracyM }), T0).accepted).toBe(true);
    expect(t.push(fix(2, 0, { accuracyM: null }), T0).accepted).toBe(true);
  });

  it('rejects an impossible jump, and ignores a position glitch', () => {
    const t = new GpsTracker();
    t.push(fix(0, 0, { speedMps: 10 }), T0);
    t.push(fix(1, 10, { speedMps: 10 }), T0 + 1000);
    expect(t.push(fix(2, 5000, { speedMps: 10 }), T0 + 2000)).toEqual({ accepted: false, reason: 'jump' });
    expect(t.push(fix(3, 30, { speedMps: 10 }), T0 + 3000).accepted).toBe(true);
    expect(t.snapshot(T0 + 3000).rejected.jump).toBe(1);
  });

  it('rejects an impossible change of speed', () => {
    const t = new GpsTracker();
    t.push(fix(0, 0, { speedMps: 0 }), T0);
    expect(t.push(fix(1, 5, { speedMps: 60 }), T0 + 1000)).toEqual({ accepted: false, reason: 'jump' });
  });

  it('starts again from a new baseline after repeated jumps, so a bad first fix cannot lock it out', () => {
    const t = new GpsTracker();
    t.push(fix(0, 0, { speedMps: 10 }), T0); // the wrong place
    let verdict;
    for (let i = 1; i <= GATES.maxConsecutiveJumps; i += 1) {
      verdict = t.push(fix(i, 50_000 + i * 10, { speedMps: 10 }), T0 + i * 1000);
    }
    expect(verdict).toEqual({ accepted: true, rebased: true });
    expect(t.push(fix(10, 50_000 + 100, { speedMps: 10 }), T0 + 10_000).accepted).toBe(true);
  });

  it('does not compare across a long gap', () => {
    const t = new GpsTracker();
    t.push(fix(0, 0, { speedMps: 10 }), T0);
    expect(t.push(fix(60, 5000, { speedMps: 10 }), T0 + 60_000)).toEqual({ accepted: true, rebased: false });
  });
});

describe('trip numbers', () => {
  it('keeps the top speed and counts distance only while moving', () => {
    const t = new GpsTracker();
    t.push(fix(0, 0, { speedMps: 0 }), T0);
    t.push(fix(1, 1, { speedMps: 0 }), T0 + 1000); // wander while standing still
    t.push(fix(2, 11, { speedMps: 10 }), T0 + 2000);
    t.push(fix(3, 31, { speedMps: 20 }), T0 + 3000);
    t.push(fix(4, 41, { speedMps: 5 }), T0 + 4000);
    const s = t.snapshot(T0 + 4000);
    expect(s.maxSpeedKmh).toBeCloseTo(72, 5);
    expect(s.distanceM).toBeCloseTo(40, 0);
  });

  it('reset starts a new trip but keeps the last fix; clear forgets it', () => {
    const t = new GpsTracker();
    t.push(fix(0, 0, { speedMps: 10 }), T0);
    t.reset();
    const s = t.snapshot(T0);
    expect([s.maxSpeedKmh, s.distanceM, s.samples]).toEqual([null, 0, 0]);
    expect(s.speedKmh).toBeCloseTo(36, 5);
    t.clear();
    expect(t.snapshot(T0).speedKmh).toBeNull();
    expect(t.snapshot(T0).freshness).toBe('none');
  });

  it('reports the update rate and recent accuracy', () => {
    const t = new GpsTracker();
    for (let i = 0; i < 5; i += 1) t.push(fix(i * 0.5, i * 5, { speedMps: 10, accuracyM: 3 + i }), T0 + i * 500);
    const s = t.snapshot(T0 + 2000);
    expect(s.rateHz).toBeCloseTo(2, 5);
    expect(s.accuracyM).toBe(7);
  });
});

describe('freshness and quality', () => {
  it('goes live, stale, then lost as time passes without a fix', () => {
    const t = new GpsTracker();
    expect(t.snapshot(T0).freshness).toBe('none');
    t.push(fix(0, 0, { speedMps: 10 }), T0);
    expect(t.snapshot(T0 + GATES.staleAfterMs).freshness).toBe('live');
    expect(t.snapshot(T0 + GATES.staleAfterMs + 1).freshness).toBe('stale');
    expect(t.snapshot(T0 + GATES.lostAfterMs).freshness).toBe('stale');
    expect(t.snapshot(T0 + GATES.lostAfterMs + 1).freshness).toBe('lost');
    expect(t.snapshot(T0 + GATES.lostAfterMs + 1).quality).toBe('none');
  });

  it('grades by accuracy, and never better than allowed', () => {
    expect(gradeQuality({ freshness: 'live', accuracyM: 3, approximate: false })).toBe('good');
    expect(gradeQuality({ freshness: 'live', accuracyM: 5, approximate: false })).toBe('good');
    expect(gradeQuality({ freshness: 'live', accuracyM: 8, approximate: false })).toBe('fair');
    expect(gradeQuality({ freshness: 'live', accuracyM: 15, approximate: false })).toBe('poor');
    expect(gradeQuality({ freshness: 'live', accuracyM: null, approximate: false })).toBe('fair');
    expect(gradeQuality({ freshness: 'live', accuracyM: 2, approximate: true })).toBe('poor');
    expect(gradeQuality({ freshness: 'stale', accuracyM: 2, approximate: false })).toBe('poor');
    expect(gradeQuality({ freshness: 'none', accuracyM: null, approximate: false })).toBe('none');
  });

  it('shows approximate location as poor', () => {
    const t = new GpsTracker();
    t.setApproximate(true);
    t.push(fix(0, 0, { speedMps: 10, accuracyM: 2 }), T0);
    const s = t.snapshot(T0);
    expect(s.quality).toBe('poor');
    expect(s.approximate).toBe(true);
  });
});

describe('replay of a constant-acceleration run', () => {
  it('follows speed up to 100 km/h with Doppler samples at 1 Hz', () => {
    const t = new GpsTracker();
    const a = 3; // m/s²
    for (let i = 0; i <= 10; i += 1) {
      const v = a * i;
      t.push(fix(i, 0.5 * a * i * i, { speedMps: v, accuracyM: 3 }), T0 + i * 1000);
    }
    const s = t.snapshot(T0 + 10_000);
    expect(s.speedKmh).toBeCloseTo(108, 5);
    expect(s.samples).toBe(11);
    expect(s.rejected).toEqual({ time: 0, accuracy: 0, jump: 0 });
    expect(s.distanceM).toBeCloseTo(150, 0);
  });
});

 it('ages delayed fixes by sensor time and never carries forward unknown accuracy', () => {
   const t = new GpsTracker();
   t.push(fix(0, 0, { speedMps: 1 }), T0 + 5000);
   expect(t.snapshot(T0 + 5000).freshness).toBe('stale');
   t.push(fix(6, 6, { speedMps: 1, accuracyM: null }), T0 + 6000);
   expect(t.snapshot(T0 + 6000).accuracyM).toBeNull();
 });
 it('has no top speed before any speed is measured and rejects invalid coordinates', () => {
   const t = new GpsTracker();
   t.push(fix(0, 0), T0);
   expect(t.snapshot(T0).maxSpeedKmh).toBeNull();
   expect(t.push(fix(1, 0, { lat: NaN }), T0 + 1000).accepted).toBe(false);
   expect(t.push(fix(1, 0, { speedMps: 200 }), T0 + 1000).accepted).toBe(false);
 });
