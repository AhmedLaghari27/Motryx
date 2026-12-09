import type { GpsSnapshot } from '@/core/gps/types';
import { startRule, type TestDef } from './tests';

/** The part of a GPS snapshot that arming depends on. */
export type GpsInput = Pick<GpsSnapshot, 'freshness' | 'quality' | 'approximate' | 'speedKmh' | 'samples'>;

export type Blocker =
  | 'safety' // the closed-course confirmation has not been given
  | 'no-fix' // no live fix
  | 'quality' // GPS quality is Poor or No signal
  | 'approximate' // only approximate location is allowed
  | 'not-stopped' // a standing start needs a steady stop
  | 'too-fast'; // a rolling start needs to be below the start speed

/** Speeds at or below this are standing still. */
export const STOPPED_KMH = 1;
/** Steady stop: this many new fixes in a row at or below STOPPED_KMH. */
export const STOPPED_FIXES = 3;
export const COUNTDOWN_MS = 3000;

export type ArmInput = {
  test: TestDef;
  safetyAck: boolean;
  gps: GpsInput | null;
  /** New fixes in a row that were standing still */
  stoppedFixes: number;
};

/** Everything that stops a run from being armed right now. Empty means it can be armed. */
export function armBlockers({ test, safetyAck, gps, stoppedFixes }: ArmInput): Blocker[] {
  const blockers: Blocker[] = [];
  if (!safetyAck) blockers.push('safety');

  if (!gps || gps.freshness !== 'live') {
    blockers.push('no-fix');
    return blockers;
  }
  if (gps.approximate) blockers.push('approximate');
  else if (gps.quality !== 'good' && gps.quality !== 'fair') blockers.push('quality');

  const rule = startRule(test);
  if (rule === 'standing' && stoppedFixes < STOPPED_FIXES) blockers.push('not-stopped');
  if (rule === 'rolling' && test.kind === 'speed-range') {
    if (gps.speedKmh === null || gps.speedKmh >= test.fromKmh) blockers.push('too-fast');
  }
  return blockers;
}

/** The order blockers are shown in: the ones the person can fix first come first. */
export const BLOCKER_ORDER: readonly Blocker[] = ['safety', 'no-fix', 'approximate', 'quality', 'not-stopped', 'too-fast'];
