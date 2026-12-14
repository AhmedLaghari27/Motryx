import { arcPath, polar, tickLine, valueToAngle } from '@/utils/gaugeGeometry';

describe('gauge geometry', () => {
  it('maps the dial fraction to a 240 degree sweep and clamps', () => {
    expect(valueToAngle(0)).toBe(150);
    expect(valueToAngle(0.5)).toBe(270);
    expect(valueToAngle(1)).toBe(390);
    expect(valueToAngle(-1)).toBe(150);
    expect(valueToAngle(3)).toBe(390);
  });

  it('puts the top of the dial straight above the centre', () => {
    const p = polar(100, 100, 80, 270);
    expect(p.x).toBeCloseTo(100, 6);
    expect(p.y).toBeCloseTo(20, 6);
  });

  it('builds arc paths and picks the large-arc flag by sweep', () => {
    expect(arcPath(100, 100, 78, 0, 1)).toMatch(/^M [\d.]+ [\d.]+ A 78 78 0 1 1 /);
    expect(arcPath(100, 100, 78, 0.84, 1)).toMatch(/A 78 78 0 0 1 /);
  });

  it('draws ticks radially', () => {
    const t = tickLine(100, 100, 87, 95, 0.5);
    expect(t.x1).toBeCloseTo(100, 6);
    expect(t.y1).toBeCloseTo(13, 6);
    expect(t.y2).toBeCloseTo(5, 6);
  });
});

import { dialPosition } from '@/utils/gaugeGeometry';
import { fraction } from '@/core/dashboard/gaugeRange';
import type { Reading } from '@/types/telemetry';
const reading: Reading = {
  sensorId: 'engine.rpm',
  value: 2400,
  unit: 'rpm',
  status: 'live',
  source: 'OBD',
  timestamp: 1,
};
it('places the real value and typed red zone on the same scale', () => {
  const range = { min: 0, max: 8000 };
  expect(valueToAngle(fraction(2400, range)!)).toBe(222);
  expect(valueToAngle(fraction(6500, range)!)).toBe(345);
  expect(dialPosition(reading, 2)).toBe(1);
  expect(dialPosition(reading, -1)).toBe(0);
});
it.each(['unknown', 'unsupported', 'error'] as const)(
  'has no %s needle even with numeric data',
  (status) => {
    expect(dialPosition({ ...reading, status }, 0.3)).toBeNull();
  },
);
it('retains real zero and stale values but rejects missing, invalid and waiting values', () => {
  expect(dialPosition({ ...reading, value: 0 }, 0)).toBe(0);
  expect(dialPosition({ ...reading, status: 'stale' }, 0.3)).toBe(0.3);
  expect(dialPosition(reading, 0.3, 'Waiting')).toBeNull();
  expect(dialPosition({ ...reading, value: NaN }, 0.3)).toBeNull();
  expect(dialPosition({ ...reading, value: null }, 0)).toBeNull();
  expect(dialPosition(reading, NaN)).toBeNull();
});
