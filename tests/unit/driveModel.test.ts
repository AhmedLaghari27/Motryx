import { drivePids, driveReading, driveSensors, parseRpmScale } from '@/features/drive/model';
import type { Reading } from '@/types/telemetry';
const caps = {
  discoveredAt: 0,
  supportedPids: [0x0c, 0x0d, 0x05, 0x2f, 0x11],
  highestRangeBase: 0x40,
  complete: true,
};
const rpm: Reading = {
  sensorId: 'engine.rpm',
  value: 2500,
  unit: 'rpm',
  status: 'live',
  timestamp: 1000,
  source: 'OBD-II Mode 01',
};
it('polls just supported Drive sensors, with explicit speed source and fuel/throttle selection', () => {
  expect(drivePids(caps, 'obd')).toEqual([0x0c, 0x0d, 0x05, 0x2f]);
  expect(drivePids(caps, 'gps')).toEqual([0x0c, 0x05, 0x2f]);
  expect(driveSensors({ ...caps, supportedPids: [0x11] }, 'obd')).toContain('throttle.position');
  expect(drivePids({ ...caps, supportedPids: [0x11] }, 'obd')).toEqual([0x11]);
  expect(drivePids(null, 'obd')).toEqual([]);
});
it('missing and unsupported values stay null; unknown is distinct from unsupported', () => {
  expect(driveReading('engine.rpm', undefined, null, false, 1000, 2000)).toMatchObject({
    reading: { value: null, status: 'unknown' },
    waiting: 'Connect an adapter',
  });
  expect(
    driveReading('engine.rpm', rpm, { ...caps, supportedPids: [] }, true, 1000, 2000).reading,
  ).toMatchObject({ value: null, status: 'unsupported' });
});
it('ages and disconnects live data without replacing the measured value', () => {
  expect(driveReading('engine.rpm', rpm, caps, true, 4000, 2000).reading).toMatchObject({
    value: 2500,
    status: 'stale',
  });
  expect(driveReading('engine.rpm', rpm, caps, false, 1000, 2000).reading.status).toBe('stale');
  expect(driveReading('engine.rpm', rpm, caps, true, 1000, 2000).reading).toBe(rpm);
  expect(rpm.status).toBe('live');
});
it('validates typed scales without claiming a vehicle limit', () => {
  expect(parseRpmScale('8000', '6500')).toEqual({ max: 8000, red: 6500 });
  for (const [max, red] of [
    ['NaN', '6500'],
    ['8000', '8000'],
    ['8000', '0'],
    ['500', '300'],
    ['Infinity', '5000'],
    ['20001', '6500'],
  ])
    expect(parseRpmScale(max!, red!)).toBeNull();
});
