/** One position fix as the phone reports it. */
export type GpsSample = {
  /** The fix's own timestamp (ms epoch). Speed maths uses this, never the arrival time. */
  t: number;
  lat: number;
  lon: number;
  /** Doppler speed in m/s when the phone provides one; null when it does not. */
  speedMps: number | null;
  /** Horizontal accuracy in metres; null when the phone does not say. */
  accuracyM: number | null;
};

export type SpeedSource = 'doppler' | 'derived';

export type GpsQuality = 'good' | 'fair' | 'poor' | 'none';

/** "lost" is no fix for a long time, "none" is no fix since starting. */
export type FixFreshness = 'none' | 'live' | 'stale' | 'lost';

export type RejectReason = 'time' | 'accuracy' | 'jump';

export type GpsSnapshot = {
  freshness: FixFreshness;
  /** km/h, or null when no speed is known yet */
  speedKmh: number | null;
  speedSource: SpeedSource | null;
  /** When the last accepted fix arrived (ms epoch), or null */
  fixAt: number | null;
  /** Timestamp of the accepted sensor fix, for performance timing. */
  sampleAt?: number | null;
  maxSpeedKmh: number | null;
  distanceM: number;
  quality: GpsQuality;
  accuracyM: number | null;
  /** Fixes per second, from recent fixes; null until two have arrived */
  rateHz: number | null;
  samples: number;
  rejected: Record<RejectReason, number>;
  /** The phone only gave approximate location */
  approximate: boolean;
};

export type LocationErrorCode = 'PERMISSION' | 'SERVICES_OFF' | 'UNAVAILABLE';

export class LocationError extends Error {
  readonly code: LocationErrorCode;
  constructor(code: LocationErrorCode, message: string) {
    super(message);
    this.name = 'LocationError';
    this.code = code;
  }
}

/**
 * Where fixes come from. Kept behind an interface so an external high-rate GNSS receiver
 * can replace the phone's location later.
 */
export interface LocationSource {
  /** Starts delivering fixes. Rejects with a LocationError. Resolves with whether location is precise. */
  start(onSample: (sample: GpsSample) => void, onError: (error: LocationError) => void): Promise<{ precise: boolean }>;
  stop(): void;
}
