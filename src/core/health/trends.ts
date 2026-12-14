import type { SessionSensorStat } from './types';

/** A session with fewer samples than this says too little about a sensor to be one point on a trend. */
export const MIN_SAMPLES = 20;
/** The least number of sessions before any comparison is made. */
export const MIN_SESSIONS = 4;
/** How many earlier sessions form the baseline. */
export const BASELINE_SESSIONS = 10;

export type TrendPoint = { sessionId: string; startedAt: number; avg: number; min: number; max: number; count: number };
export type Trend = { sensorId: string; points: TrendPoint[] };

/** Sensors with at least two usable sessions, each as points oldest to newest. */
export function buildTrends(stats: readonly SessionSensorStat[]): Trend[] {
  const bySensor = new Map<string, TrendPoint[]>();
  for (const s of stats) {
    if (s.count < MIN_SAMPLES) continue;
    const list = bySensor.get(s.sensorId) ?? [];
    list.push({ sessionId: s.sessionId, startedAt: s.startedAt, avg: s.avg, min: s.min, max: s.max, count: s.count });
    bySensor.set(s.sensorId, list);
  }
  return [...bySensor.entries()]
    .map(([sensorId, points]) => ({ sensorId, points: points.sort((a, b) => a.startedAt - b.startedAt) }))
    .filter((t) => t.points.length >= 2)
    .sort((a, b) => a.sensorId.localeCompare(b.sensorId));
}

export type TrendVerdict = 'not-enough' | 'steady' | 'higher' | 'lower';

export type TrendSummary = {
  sessions: number;
  verdict: TrendVerdict;
  latestAvg: number;
  /** Mean of the earlier session averages. Null when there is not enough to compare. */
  baselineAvg: number | null;
  /** The change that would have counted as different: twice the usual spread between sessions */
  threshold: number | null;
};

/**
 * The newest session's average against the earlier ones. It only says "higher" or "lower" when the
 * newest is further from the earlier average than twice the usual spread between earlier sessions
 * (or 1% of the average, if they were all identical). Otherwise it says steady. It never says a
 * value is good or bad: that depends on the car.
 */
export function summarizeTrend(trend: Trend): TrendSummary {
  const points = trend.points;
  const latest = points[points.length - 1] as TrendPoint;
  const earlier = points.slice(Math.max(0, points.length - 1 - BASELINE_SESSIONS), points.length - 1);
  if (points.length < MIN_SESSIONS) {
    return { sessions: points.length, verdict: 'not-enough', latestAvg: latest.avg, baselineAvg: null, threshold: null };
  }
  const mean = earlier.reduce((sum, p) => sum + p.avg, 0) / earlier.length;
  const variance = earlier.reduce((sum, p) => sum + (p.avg - mean) ** 2, 0) / earlier.length;
  const threshold = Math.max(2 * Math.sqrt(variance), Math.abs(mean) * 0.01, 1e-9);
  const diff = latest.avg - mean;
  const verdict: TrendVerdict = Math.abs(diff) > threshold ? (diff > 0 ? 'higher' : 'lower') : 'steady';
  return { sessions: points.length, verdict, latestAvg: latest.avg, baselineAvg: mean, threshold };
}
