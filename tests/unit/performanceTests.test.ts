import { BUILT_IN_TESTS, getTest, KMH_PER_MPH, METERS_PER_MILE, startRule, TEST_GROUPS } from '@/core/performance/tests';

describe('built-in tests', () => {
  it('has the eight tests from the spec with unique ids and labels', () => {
    expect(BUILT_IN_TESTS).toHaveLength(8);
    expect(new Set(BUILT_IN_TESTS.map((e) => e.test.id)).size).toBe(8);
    expect(new Set(BUILT_IN_TESTS.map((e) => e.test.label)).size).toBe(8);
    expect(BUILT_IN_TESTS.every((e) => TEST_GROUPS.includes(e.group))).toBe(true);
  });

  it('uses exact unit conversions', () => {
    expect(KMH_PER_MPH).toBe(1.609344);
    expect(METERS_PER_MILE).toBe(1609.344);
    const sixty = getTest('0-60mph');
    expect(sixty?.kind === 'speed-range' && sixty.toKmh).toBeCloseTo(96.56064, 5);
    const rolling = getTest('60-130mph');
    expect(rolling?.kind === 'speed-range' && rolling.fromKmh).toBeCloseTo(96.56064, 5);
    expect(rolling?.kind === 'speed-range' && rolling.toKmh).toBeCloseTo(209.21472, 5);
    expect(getTest('1-8-mile')).toMatchObject({ meters: 201.168 });
    expect(getTest('1-4-mile')).toMatchObject({ meters: 402.336 });
    expect(getTest('100-0kmh')).toMatchObject({ kind: 'brake', fromKmh: 100, toKmh: 0 });
  });

  it('classifies how each run starts', () => {
    expect(startRule(getTest('0-100kmh')!)).toBe('standing');
    expect(startRule(getTest('1-4-mile')!)).toBe('standing');
    expect(startRule(getTest('100-200kmh')!)).toBe('rolling');
    expect(startRule(getTest('60-130mph')!)).toBe('rolling');
    expect(startRule(getTest('100-0kmh')!)).toBe('braking');
  });

  it('finds nothing for an unknown id', () => {
    expect(getTest('nope')).toBeUndefined();
  });
});
