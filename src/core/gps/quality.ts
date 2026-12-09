import { GATES } from './gates';
import type { FixFreshness, GpsQuality } from './types';

export type QualityInput = {
  freshness: FixFreshness;
  /** Mean horizontal accuracy of recent accepted fixes, or null when unknown */
  accuracyM: number | null;
  approximate: boolean;
};

/**
 * Good, Fair, Poor or No signal. Approximate location and a stale fix can never be better than Poor;
 * an unknown accuracy can never be better than Fair.
 */
export function gradeQuality({ freshness, accuracyM, approximate }: QualityInput): GpsQuality {
  if (freshness === 'none' || freshness === 'lost') return 'none';
  if (freshness === 'stale' || approximate) return 'poor';
  if (accuracyM === null) return 'fair';
  if (accuracyM <= GATES.goodAccuracyM) return 'good';
  if (accuracyM <= GATES.fairAccuracyM) return 'fair';
  return 'poor';
}

export const QUALITY_LABEL: Record<GpsQuality, string> = {
  good: 'Good',
  fair: 'Fair',
  poor: 'Poor',
  none: 'No signal',
};
