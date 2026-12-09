/** The numbers that decide which fixes are trusted. Kept together so they are easy to review. */
export const GATES = {
  /** Fixes less accurate than this are rejected. */
  maxAccuracyM: 20,
  /** Quality grades by recent mean accuracy. */
  goodAccuracyM: 5,
  fairAccuracyM: 10,
  /** Above this implied speed (432 km/h) a fix is a jump, not driving. */
  maxSpeedMps: 120,
  /** Above this change of speed per second (about 2 g) a fix is a jump. */
  maxAccelMps2: 20,
  /** After a gap this long, the next fix starts a new baseline instead of being compared. */
  gapResetMs: 10_000,
  /** If this many fixes in a row look like jumps, the baseline was wrong: start again from the new one. */
  maxConsecutiveJumps: 5,
  /** Speeds below this are standing still. 0.3 m/s is about 1 km/h. */
  noiseFloorMps: 0.3,
  /** No new fix for this long and the speed is shown as stale. */
  staleAfterMs: 2000,
  /** No new fix for this long and the signal is treated as lost. */
  lostAfterMs: 10_000,
  /** Below this rate, results are coarse. */
  lowRateHz: 2,
} as const;
