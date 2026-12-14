import type { Reading } from '@/types/telemetry';
import { GATES } from './gates';
import type { GpsQuality, GpsSnapshot } from './types';

export const GPS_SPEED_ID = 'gps.speed';

export type SpeedView = {
  reading: Reading;
  /** Set when there is nothing to show yet: the tile says why instead of a number. */
  waiting?: string;
};

/** The GPS speed in the same five honest states every other sensor uses. */
export function speedView(snapshot: GpsSnapshot): SpeedView {
  const base = { sensorId: GPS_SPEED_ID, unit: 'km/h', timestamp: snapshot.sampleAt ?? snapshot.fixAt };
  const source = snapshot.speedSource === 'derived' ? 'GPS · from position' : 'GPS';

  if (snapshot.freshness === 'none') {
    return { reading: { ...base, value: null, status: 'unknown', source }, waiting: 'Waiting for a GPS fix. Go outside or near a window.' };
  }
  if (snapshot.freshness === 'lost') {
    return {
      reading: { ...base, value: null, status: 'error', source, error: { code: 'NO_DATA', message: 'No GPS signal' } },
    };
  }
  if (snapshot.speedKmh === null) {
    return { reading: { ...base, value: null, status: 'unknown', source }, waiting: 'Getting speed from the next fix…' };
  }
  return {
    reading: { ...base, value: snapshot.speedKmh, status: snapshot.freshness === 'live' ? 'live' : 'stale', source },
  };
}

/** What the quality chip should explain. Never colour alone. */
export function qualityDetail(snapshot: GpsSnapshot): string {
  const { quality } = snapshot;
  if (snapshot.approximate) {
    return 'Precise location is off. Turn it on for Motryx in system settings.';
  }
  if (quality === 'none') {
    return snapshot.freshness === 'none' ? 'No fix yet.' : 'No new fix for 10 seconds or more.';
  }
  if (snapshot.freshness === 'stale') return 'The last fix is more than 2 seconds old.';
  if (quality === 'poor') return 'Accuracy is weak. Speed may be off. Move to open sky.';
  if (quality === 'fair') return 'Accuracy is fair.';
  return 'Accuracy is good.';
}

export function rateText(snapshot: GpsSnapshot): string {
  if (snapshot.rateHz === null) return 'Measuring update rate…';
  const hz = snapshot.rateHz.toFixed(snapshot.rateHz < 10 ? 1 : 0);
  return snapshot.rateHz < GATES.lowRateHz ? `${hz} updates per second. Speed changes in steps.` : `${hz} updates per second.`;
}

export const QUALITY_TONE: Record<GpsQuality, 'live' | 'accent' | 'stale' | 'error'> = {
  good: 'live',
  fair: 'accent',
  poor: 'stale',
  none: 'error',
};
