import { z } from 'zod';

export const RunResultSchema = z.object({
  id: z.string().min(1),
  testId: z.string(),
  testLabel: z.string(),
  vehicleId: z.string().nullable(),
  vehicleName: z.string().nullable(),
  createdAt: z.number().finite(),
  endedAt: z.number().finite().nullable(),
  status: z.enum(['completed', 'cancelled', 'invalid']),
  reason: z.string().nullable(),
  elapsedMs: z.number().nonnegative().nullable(),
  distanceM: z.number().nonnegative().nullable(),
  sampleCount: z.number().int().nonnegative(),
  rejectedCount: z.number().int().nonnegative(),
  coarse: z.boolean(),
  interpolated: z.boolean(),
  worstAccuracyM: z.number().nonnegative().nullable(),
  minRateHz: z.number().nonnegative().nullable(),
  appVersion: z.string(),
  method: z.enum(['gps-v1-1kmh-no-rollout', 'gps-v2-raw-1kmh-no-rollout']),
});
export type RunResult = z.infer<typeof RunResultSchema>;
export const eligible = (r: RunResult) =>
  r.status === 'completed' &&
  !r.coarse &&
  r.rejectedCount === 0 &&
  r.elapsedMs !== null &&
  r.elapsedMs > 0 &&
  r.vehicleId !== null &&
  r.endedAt !== null &&
  r.sampleCount >= 2 &&
  r.minRateHz !== null &&
  r.minRateHz >= 2 &&
  r.worstAccuracyM !== null &&
  r.worstAccuracyM <= 5;
export const comparable = (a: RunResult, b: RunResult) =>
  eligible(a) &&
  eligible(b) &&
  a.testId === b.testId &&
  a.vehicleId === b.vehicleId &&
  a.method === b.method;
export function personalBest(run: RunResult, all: RunResult[]): boolean {
  return (
    eligible(run) &&
    !all.some((other) => comparable(run, other) && other.elapsedMs! < run.elapsedMs!)
  );
}
export function qualityNote(r: RunResult): string {
  if (r.status !== 'completed') return 'No valid result. Excluded from personal bests.';
  if (r.coarse || r.rejectedCount > 0) return 'Coarse GPS estimate. Excluded from personal bests.';
  return 'GPS estimate, not certified timing. Weather, slope and road conditions were not measured.';
}
export function resultSummary(r: RunResult): string {
  return [
    'MOTRYX · ' + r.testLabel,
    r.vehicleName ?? 'Unknown vehicle',
    new Date(r.createdAt).toLocaleString(),
    `Status: ${r.status}${r.reason ? ' · ' + r.reason : ''}`,
    r.status === 'completed' && r.elapsedMs !== null
      ? `Time: ${(r.elapsedMs / 1000).toFixed(1)} s`
      : 'No valid result',
    r.distanceM === null ? 'Distance unavailable' : `Distance: ${r.distanceM.toFixed(1)} m`,
    `${r.sampleCount} accepted fixes · ${r.rejectedCount} rejected`,
    `Lowest reported rate: ${r.minRateHz === null ? 'unknown' : r.minRateHz.toFixed(1) + ' Hz'}`,
    `Worst reported accuracy: ${r.worstAccuracyM === null ? 'unknown' : r.worstAccuracyM.toFixed(0) + ' m'}`,
    qualityNote(r),
    'GPS method: 1 km/h standing/braking threshold; no rollout. Closed course only.',
    `Motryx ${r.appVersion}`,
  ].join('\n');
}
