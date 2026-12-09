/** Exact conversions. The PRD's 201.2 m and 402.3 m are rounded for display only. */
export const KMH_PER_MPH = 1.609344;
export const METERS_PER_MILE = 1609.344;

/** Adding a test means adding data here, not new logic. */
export type TestDef =
  | { id: string; kind: 'speed-range'; label: string; fromKmh: number; toKmh: number }
  | { id: string; kind: 'distance'; label: string; meters: number }
  | { id: string; kind: 'brake'; label: string; fromKmh: number; toKmh: 0 };

export type TestGroup = 'Acceleration' | 'Rolling' | 'Distance' | 'Braking';

export type TestEntry = { group: TestGroup; test: TestDef };

const mph = (value: number) => value * KMH_PER_MPH;

export const BUILT_IN_TESTS: readonly TestEntry[] = [
  { group: 'Acceleration', test: { id: '0-100kmh', kind: 'speed-range', label: '0–100 km/h', fromKmh: 0, toKmh: 100 } },
  { group: 'Acceleration', test: { id: '0-60mph', kind: 'speed-range', label: '0–60 mph', fromKmh: 0, toKmh: mph(60) } },
  { group: 'Acceleration', test: { id: '0-200kmh', kind: 'speed-range', label: '0–200 km/h', fromKmh: 0, toKmh: 200 } },
  { group: 'Rolling', test: { id: '100-200kmh', kind: 'speed-range', label: '100–200 km/h', fromKmh: 100, toKmh: 200 } },
  { group: 'Rolling', test: { id: '60-130mph', kind: 'speed-range', label: '60–130 mph', fromKmh: mph(60), toKmh: mph(130) } },
  { group: 'Distance', test: { id: '1-8-mile', kind: 'distance', label: '1/8 mile', meters: METERS_PER_MILE / 8 } },
  { group: 'Distance', test: { id: '1-4-mile', kind: 'distance', label: '1/4 mile', meters: METERS_PER_MILE / 4 } },
  { group: 'Braking', test: { id: '100-0kmh', kind: 'brake', label: '100–0 km/h braking', fromKmh: 100, toKmh: 0 } },
];

export const TEST_GROUPS: readonly TestGroup[] = ['Acceleration', 'Rolling', 'Distance', 'Braking'];

export function getTest(id: string): TestDef | undefined {
  return BUILT_IN_TESTS.find((e) => e.test.id === id)?.test;
}

/**
 * How a run begins, which decides what must be true before it can be armed:
 * - standing: from a stop. The car must be stationary, and the run starts on motion.
 * - rolling: from a speed. The car must be below the start speed.
 * - braking: starts as speed falls through the start speed. No stop is needed.
 */
export type StartRule = 'standing' | 'rolling' | 'braking';

export function startRule(test: TestDef): StartRule {
  if (test.kind === 'brake') return 'braking';
  if (test.kind === 'distance') return 'standing';
  return test.fromKmh === 0 ? 'standing' : 'rolling';
}
