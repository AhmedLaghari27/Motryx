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
  private recentAccuracy: number[] = [];
  private intervals: number[] = [];
  private samples = 0;
  private rejected: Record<RejectReason, number> = { time: 0, accuracy: 0, jump: 0 };
  private maxMps = 0;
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
    this.maxMps = 0;
    this.distanceM = 0;
    this.intervals = [];
    this.recentAccuracy = [];
    this.jumpsInARow = 0;
  }

  /** Forgets everything, including the last fix. Used when tracking stops. */
  clear(): void {
    this.reset();
    this.last = null;
  }

  push(sample: GpsSample, arrivedAt: number): Verdict {
    const prev = this.last;

    if (prev && sample.t <= prev.sample.t) return this.reject('time');
    if (sample.accuracyM !== null && sample.accuracyM > GATES.maxAccuracyM) return this.reject('accuracy');

    const dtS = prev ? (sample.t - prev.sample.t) / 1000 : 0;
    const gap = prev ? sample.t - prev.sample.t > GATES.gapResetMs : true;
    const compare = prev !== null && !gap;
    const distance = compare && prev ? haversineMeters(prev.sample.lat, prev.sample.lon, sample.lat, sample.lon) : 0;

    const { speedMps, source } = this.resolveSpeed(sample, compare ? prev : null, distance, dtS);

    let rebased = false;
    if (compare && prev) {
      const impliedMps = distance / dtS;
      const accel =
        speedMps !== null && prev.speedMps !== null ? Math.abs(speedMps - prev.speedMps) / dtS : 0;
      if (impliedMps > GATES.maxSpeedMps || accel > GATES.maxAccelMps2) {
        this.jumpsInARow += 1;
        if (this.jumpsInARow < GATES.maxConsecutiveJumps) return this.reject('jump');
        rebased = true; // the old baseline was probably the wrong one
      }
    }
    this.jumpsInARow = 0;

    this.last = { sample, arrivedAt, speedMps, source };
    this.samples += 1;
    if (sample.accuracyM !== null) {
      this.recentAccuracy.push(sample.accuracyM);
      if (this.recentAccuracy.length > 5) this.recentAccuracy.shift();
    }
    if (prev && dtS > 0 && !gap) {
      this.intervals.push(dtS);
      if (this.intervals.length > 10) this.intervals.shift();
    }
    if (speedMps !== null) {
      this.maxMps = Math.max(this.maxMps, speedMps);
      // Only count distance while moving, so standing still does not collect drift.
      if (!rebased && speedMps > 0) this.distanceM += distance;
    }
    return { accepted: true, rebased };
  }

  snapshot(now: number): GpsSnapshot {
    const fix = this.last;
    const age = fix ? now - fix.arrivedAt : null;
    let freshness: FixFreshness = 'none';
    if (age !== null) {
      freshness = age <= GATES.staleAfterMs ? 'live' : age <= GATES.lostAfterMs ? 'stale' : 'lost';
    }
    const accuracyM = this.recentAccuracy.length > 0 ? mean(this.recentAccuracy) : null;
    return {
      freshness,
      speedKmh: fix && fix.speedMps !== null ? mpsToKmh(fix.speedMps) : null,
      speedSource: fix?.source ?? null,
      fixAt: fix?.arrivedAt ?? null,
      sampleAt: fix?.sample.t ?? null,
      maxSpeedKmh: mpsToKmh(this.maxMps),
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
   * Derived speed is zero when the fixes moved less than half their uncertainty, because that
   * movement is noise. Speeds under the noise floor count as standing still.
   */
  private resolveSpeed(
    sample: GpsSample,
    prev: Fix | null,
    distance: number,
    dtS: number,
  ): { speedMps: number | null; source: SpeedSource | null } {
    const doppler = sample.speedMps;
    if (doppler !== null && Number.isFinite(doppler) && doppler >= 0) {
      return { speedMps: doppler < GATES.noiseFloorMps ? 0 : doppler, source: 'doppler' };
    }
    if (!prev || dtS <= 0) return { speedMps: null, source: null };
    const uncertainty = Math.max(prev.sample.accuracyM ?? 0, sample.accuracyM ?? 0, 3);
    if (distance < uncertainty * 0.5) return { speedMps: 0, source: 'derived' };
    const derived = distance / dtS;
    return { speedMps: derived < GATES.noiseFloorMps ? 0 : derived, source: 'derived' };
  }
}
