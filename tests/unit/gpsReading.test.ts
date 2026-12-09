import { qualityDetail, rateText, speedView } from '@/core/gps/gpsReading';
import { GpsTracker } from '@/core/gps/GpsTracker';
import type { GpsSnapshot } from '@/core/gps/types';
import { describeReading } from '@/utils/readingDisplay';

const T0 = 1_700_000_000_000;
const snap = (over: Partial<GpsSnapshot> = {}): GpsSnapshot => {
  const t = new GpsTracker();
  t.push({ t: T0, lat: 10, lon: 20, speedMps: 10, accuracyM: 3 }, T0);
  return { ...t.snapshot(T0), ...over };
};

describe('GPS speed as an honest reading', () => {
  it('is live with a number when the fix is fresh', () => {
    const { reading, waiting } = speedView(snap());
    expect(reading).toMatchObject({ status: 'live', unit: 'km/h', source: 'GPS' });
    expect(reading.value as number).toBeCloseTo(36, 5);
    expect(waiting).toBeUndefined();
  });

  it('is stale, with its age, when the fix is old', () => {
    const { reading } = speedView(snap({ freshness: 'stale' }));
    expect(reading.status).toBe('stale');
    expect(describeReading(reading, T0 + 5000).detail).toBe('Stale · 5 s ago');
  });

  it('is an error, never a number, once the signal is lost', () => {
    const { reading } = speedView(snap({ freshness: 'lost' }));
    expect(reading).toMatchObject({ status: 'error', value: null });
    expect(describeReading(reading, T0).detail).toBe('No GPS signal');
    expect(describeReading(reading, T0).valueText).toBe('!');
  });

  it('is unknown, with a reason, before any fix and before a speed exists', () => {
    const none = speedView(new GpsTracker().snapshot(T0));
    expect(none.reading).toMatchObject({ status: 'unknown', value: null });
    expect(none.waiting).toMatch(/Waiting for a GPS fix/);
    const noSpeed = speedView(snap({ speedKmh: null, speedSource: null }));
    expect(noSpeed.reading.status).toBe('unknown');
    expect(noSpeed.waiting).toMatch(/Getting speed/);
  });

  it('names a derived speed as coming from position', () => {
    expect(speedView(snap({ speedSource: 'derived' })).reading.source).toBe('GPS · from position');
  });
});

describe('quality wording', () => {
  it('explains each state in words', () => {
    expect(qualityDetail(snap())).toBe('Accuracy is good.');
    expect(qualityDetail(snap({ quality: 'fair' }))).toBe('Accuracy is fair.');
    expect(qualityDetail(snap({ quality: 'poor' }))).toMatch(/Move to open sky/);
    expect(qualityDetail(snap({ freshness: 'stale', quality: 'poor' }))).toMatch(/2 seconds old/);
    expect(qualityDetail(snap({ freshness: 'none', quality: 'none' }))).toBe('No fix yet.');
    expect(qualityDetail(snap({ freshness: 'lost', quality: 'none' }))).toMatch(/10 seconds/);
    expect(qualityDetail(snap({ approximate: true, quality: 'poor' }))).toMatch(/Precise location is off/);
  });

  it('warns that a low update rate makes speed change in steps', () => {
    expect(rateText(snap({ rateHz: null }))).toBe('Measuring update rate…');
    expect(rateText(snap({ rateHz: 1 }))).toBe('1.0 updates per second. Speed changes in steps.');
    expect(rateText(snap({ rateHz: 4 }))).toBe('4.0 updates per second.');
  });
});
