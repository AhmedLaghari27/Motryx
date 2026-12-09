import { emptyMeasurement, measure, type Measurement, type TimingFix } from './measurement';
import {
  armBlockers,
  COUNTDOWN_MS,
  STOPPED_FIXES,
  STOPPED_KMH,
  type Blocker,
  type GpsInput,
} from './arming';
import type { TestDef } from './tests';

export type CancelReason = 'user' | 'gps' | 'moved' | 'permission';
export type InvalidReason = 'signal-lost' | 'low-quality' | 'permission-revoked' | 'interrupted';

/**
 * idle → ready → countdown → measuring, with cancelled and invalid as the ways out.
 * Before the run starts, a problem cancels it. Once measuring, a problem makes the run invalid.
 * Accepted fixes drive measurement and automatic finish; UI timers never determine a result.
 */
export type RunState =
  | { phase: 'idle' }
  | {
      phase: 'ready';
      test: TestDef;
      safetyAck: boolean;
      stoppedFixes: number;
      /** Fix count at the last GPS event, so stopped fixes are only counted once each */
      lastSamples: number;
      gps: GpsInput | null;
    }
  | {
      phase: 'countdown';
      test: TestDef;
      endsAt: number;
      stoppedFixes: number;
      lastSamples: number;
      gps: GpsInput | null;
    }
  | { phase: 'measuring'; test: TestDef; goAt: number; measurement?: Measurement }
  | { phase: 'completed'; test: TestDef; measurement: Measurement }
  | { phase: 'cancelled'; test: TestDef; reason: CancelReason }
  | { phase: 'invalid'; test: TestDef; reason: InvalidReason };

export type RunEvent =
  | { type: 'SELECT'; test: TestDef }
  | { type: 'ACK_SAFETY'; value: boolean }
  /** The hold gesture finished. Ignored unless every arming condition holds right now. */
  | { type: 'ARM'; now: number }
  | { type: 'TICK'; now: number }
  | { type: 'GPS'; gps: GpsInput }
  | { type: 'FIX'; fix: TimingFix }
  | { type: 'INTERRUPT' }
  | { type: 'GPS_LOST' }
  | { type: 'PERMISSION_LOST' }
  | { type: 'CANCEL' }
  | { type: 'RESET' };

export const IDLE: RunState = { phase: 'idle' };

export function readyBlockers(state: RunState): Blocker[] {
  if (state.phase !== 'ready') return [];
  return armBlockers({
    test: state.test,
    safetyAck: state.safetyAck,
    gps: state.gps,
    stoppedFixes: state.stoppedFixes,
  });
}

const GPS_BLOCKERS: Blocker[] = ['no-fix', 'quality', 'approximate'];

export function reduce(state: RunState, event: RunEvent): RunState {
  switch (event.type) {
    case 'SELECT':
      if (state.phase === 'countdown' || state.phase === 'measuring') return state;
      // Every selection starts without the safety confirmation: it is given again each time.
      return {
        phase: 'ready',
        test: event.test,
        safetyAck: false,
        stoppedFixes: 0,
        lastSamples: 0,
        gps: null,
      };

    case 'ACK_SAFETY':
      return state.phase === 'ready' ? { ...state, safetyAck: event.value } : state;

    case 'RESET':
      return state.phase === 'countdown' || state.phase === 'measuring' ? state : IDLE;

    case 'CANCEL':
      if (state.phase === 'ready') return IDLE;
      if (state.phase === 'countdown' || state.phase === 'measuring') {
        return { phase: 'cancelled', test: state.test, reason: 'user' };
      }
      return state;

    case 'ARM': {
      if (state.phase !== 'ready' || readyBlockers(state).length > 0) return state;
      return {
        phase: 'countdown',
        test: state.test,
        endsAt: event.now + COUNTDOWN_MS,
        stoppedFixes: state.stoppedFixes,
        lastSamples: state.lastSamples,
        gps: state.gps,
      };
    }

    case 'TICK':
      if (state.phase === 'countdown' && event.now >= state.endsAt) {
        return {
          phase: 'measuring',
          test: state.test,
          goAt: state.endsAt,
          measurement: emptyMeasurement(),
        };
      }
      return state;

    case 'GPS': {
      if (state.phase === 'measuring') {
        if (event.gps.freshness === 'lost' || event.gps.freshness === 'none') {
          return { phase: 'invalid', test: state.test, reason: 'signal-lost' };
        }
        if (
          event.gps.approximate ||
          event.gps.freshness === 'stale' ||
          event.gps.quality === 'poor' ||
          event.gps.quality === 'none'
        ) {
          return { phase: 'invalid', test: state.test, reason: 'low-quality' };
        }
        return state;
      }
      if (state.phase !== 'ready' && state.phase !== 'countdown') return state;

      // Count standing-still fixes once each, and only from live fixes.
      let { stoppedFixes } = state;
      const isNew = event.gps.samples !== state.lastSamples;
      if (event.gps.freshness !== 'live') stoppedFixes = 0;
      else if (isNew) {
        stoppedFixes =
          event.gps.speedKmh !== null && event.gps.speedKmh <= STOPPED_KMH
            ? Math.min(stoppedFixes + 1, STOPPED_FIXES)
            : 0;
      }
      const next = { ...state, gps: event.gps, stoppedFixes, lastSamples: event.gps.samples };

      if (state.phase === 'countdown') {
        const blockers = armBlockers({
          test: state.test,
          safetyAck: true,
          gps: event.gps,
          stoppedFixes,
        });
        if (blockers.some((b) => GPS_BLOCKERS.includes(b)))
          return { phase: 'cancelled', test: state.test, reason: 'gps' };
        if (blockers.length > 0) return { phase: 'cancelled', test: state.test, reason: 'moved' };
      }
      return next;
    }

    case 'FIX': {
      if (state.phase !== 'measuring' || event.fix.t < state.goAt - 2000) return state;
      const measurement = measure(
        state.measurement ?? emptyMeasurement(),
        state.test,
        event.fix,
        state.goAt,
      );
      if (measurement.finished && measurement.elapsedMs <= 0)
        return { phase: 'invalid', test: state.test, reason: 'low-quality' };
      return measurement.finished
        ? { phase: 'completed', test: state.test, measurement }
        : { ...state, measurement };
    }

    case 'INTERRUPT':
      if (state.phase === 'measuring')
        return { phase: 'invalid', test: state.test, reason: 'interrupted' };
      if (state.phase === 'countdown')
        return { phase: 'cancelled', test: state.test, reason: 'user' };
      return state;

    case 'GPS_LOST':
      if (state.phase === 'measuring')
        return { phase: 'invalid', test: state.test, reason: 'signal-lost' };
      if (state.phase === 'countdown')
        return { phase: 'cancelled', test: state.test, reason: 'gps' };
      if (state.phase === 'ready') return { ...state, gps: null, stoppedFixes: 0 };
      return state;

    case 'PERMISSION_LOST':
      if (state.phase === 'measuring')
        return { phase: 'invalid', test: state.test, reason: 'permission-revoked' };
      if (state.phase === 'countdown')
        return { phase: 'cancelled', test: state.test, reason: 'permission' };
      if (state.phase === 'ready') return { ...state, gps: null, stoppedFixes: 0 };
      return state;
  }
}

/** Whole seconds left, counting 3, 2, 1. Never below 1 while the countdown is running. */
export function countdownSeconds(state: RunState, now: number): number | null {
  if (state.phase !== 'countdown') return null;
  return Math.max(1, Math.ceil((state.endsAt - now) / 1000));
}
