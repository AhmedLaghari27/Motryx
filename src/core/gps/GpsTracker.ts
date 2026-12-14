import { GATES } from './gates';
import { haversineMeters, mpsToKmh } from './geo';
import { gradeQuality } from './quality';
import type { FixFreshness, GpsSample, GpsSnapshot, RejectReason, SpeedSource } from './types';

type Fix = {
  sample: GpsSample;
  arrivedAt: number;
  speedMps: number | null;
  source: SpeedSource | null;
};

export type Verdict = { accepted: true; rebased: boolean } | { accepted: false; reason: RejectReason };

const mean = (values: number[]) => values.reduce((a, b) => a + b, 0) / values.length;

/**
 * Turns raw fixes into an honest speed. It rejects fixes it cannot trust (out of order, too
 * inaccurate, impossible jumps), prefers the phone's Doppler speed, and says how fresh the
 * last fix is. Pure logic: time is passed in, so it is fully testable.
 */
export class GpsTracker {
  private last: Fix | null = null;
  private intervals: number[] = [];
  private samples = 0;
  private rejected: Record<RejectReason, number> = { time: 0, accuracy: 0, jump: 0 };
  private maxMps: number | null = null;
  private distanceM = 0;
  private jumpsInARow = 0;
  private approximate = false;

  setApproximate(value: boolean): void {
    this.approximate = value;
  }

  /** Starts a fresh trip: maximum, distance and counts. The last fix is kept. */
  reset(): void {
    this.samples = 0;
    this.rejected = { time: 0, accuracy: 0, jump: 0 };
    this.maxMps = null;
    this.distanceM = 0;
    this.intervals = [];
    this.jumpsInARow = 0;
  }

  /** Forgets everything, including the last fix. Used when tracking stops. */
  clear(): void {
    this.reset();
    this.last = null;
  }

  push(sample: GpsSample, arrivedAt: number): Verdict {
    const prev = this.last;

    if (!Number.isFinite(sample.t) || (prev && sample.t <= prev.sample.t)) return this.reject('time');
    if (sample.accuracyM !== null && sample.accuracyM > GATES.maxAccuracyM) return this.reject('accuracy');

    if (!Number.isFinite(sample.lat) || !Number.isFinite(sample.lon) || Math.abs(sample.lat) > 90 || Math.abs(sample.lon) > 180) return this.reject('jump');
    if (sample.speedMps !== null && sample.speedMps > GATES.maxSpeedMps) return this.reject('jump');

    const dtS = prev ? (sample.t - prev.sample.t) / 1000 : 0;
    const gap = prev ? sample.t - prev.sample.t > GATES.gapResetMs : true;
    const compare = prev !== null && !gap;
    const distance = compare && prev ? haversineMeters(prev.sample.lat, prev.sample.lon, sample.lat, sample.lon) : 0;

    let { speedMps, source } = this.resolveSpeed(sample, compare ? prev : null, distance, dtS);

    let rebased = false;
    if (compare && prev) {
      const impliedMps = distance / dtS;
      const accel =
        speedMps !== null && prev.speedMps !== null ? Math.abs(speedMps - prev.speedMps) / dtS : 0;
      if (impliedMps > GATES.maxSpeedMps || accel > GATES.maxAccelMps2) {
        this.jumpsInARow += 1;
        if (this.jumpsInARow < GATES.maxConsecutiveJumps) return this.reject('jump');
        rebased = true; // the old baseline was probably the wrong one
        if (source === 'derived') { speedMps = null; source = null; }
      }
    }
    this.jumpsInARow = 0;

    this.last = { sample, arrivedAt, speedMps, source };
    this.samples += 1;
    if (prev && dtS > 0 && !gap) {
      this.intervals.push(dtS);
      if (this.intervals.length > 10) this.intervals.shift();
    }
    if (speedMps !== null) {
      this.maxMps = this.maxMps === null ? speedMps : Math.max(this.maxMps, speedMps);
      // Only count distance while moving, so standing still does not collect drift.
      if (!rebased && speedMps > 0) this.distanceM += distance;
    }
    return { accepted: true, rebased };
  }

  snapshot(now: number): GpsSnapshot {
    const fix = this.last;
    const age = fix ? now - Math.min(fix.sample.t, fix.arrivedAt) : null;
    let freshness: FixFreshness = 'none';
    if (age !== null) {
      freshness = age <= GATES.staleAfterMs ? 'live' : age <= GATES.lostAfterMs ? 'stale' : 'lost';
    }
    const accuracyM = fix?.sample.accuracyM ?? null;
    return {
      freshness,
      speedKmh: fix && fix.speedMps !== null ? mpsToKmh(fix.speedMps) : null,
      speedSource: fix?.source ?? null,
      fixAt: fix?.arrivedAt ?? null,
      sampleAt: fix?.sample.t ?? null,
      maxSpeedKmh: this.maxMps === null ? null : mpsToKmh(this.maxMps),
      distanceM: this.distanceM,
      quality: gradeQuality({ freshness, accuracyM, approximate: this.approximate }),
      accuracyM,
      rateHz: this.intervals.length > 0 ? 1 / mean(this.intervals) : null,
      samples: this.samples,
      rejected: { ...this.rejected },
      approximate: this.approximate,
    };
  }

  private reject(reason: RejectReason): Verdict {
    this.rejected[reason] += 1;
    return { accepted: false, reason };
  }

  /**
   * Doppler speed when the phone gives a usable one; otherwise distance over time between fixes.
   * Values are never clamped to zero or smoothed; uncertainty is reported separately.
   */
  private resolveSpeed(
    sample: GpsSample,
    prev: Fix | null,
    distance: number,
    dtS: number,
  ): { speedMps: number | null; source: SpeedSource | null } {
    const doppler = sample.speedMps;
    if (doppler !== null && Number.isFinite(doppler) && doppler >= 0) {
      return { speedMps: doppler, source: 'doppler' };
    }
    if (!prev || dtS <= 0) return { speedMps: null, source: null };
    const derived = distance / dtS;
    return { speedMps: derived, source: 'derived' };
  }
}
