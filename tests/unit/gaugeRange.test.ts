import {
  defaultRange,
  displayUnit,
  fraction,
  fromDisplayValue,
  outsideRange,
  parseNumber,
  rangeEndText,
  resolveRange,
  toDisplayValue,
} from '@/core/dashboard/gaugeRange';
import { getSensorById, MODE01_SENSORS } from '@/core/obd/pid-registry/registry';
import { newTile } from '@/core/dashboard/model';

const rpm = getSensorById('engine.rpm')!;
const coolant = getSensorById('temp.coolant')!;

describe('gauge ranges', () => {
  it('uses a sensible default scale, and the registry limits for sensors without one', () => {
    expect(defaultRange(rpm)).toEqual({ min: 0, max: 8000 });
    expect(defaultRange(getSensorById('vehicle.runtime')!)).toEqual({ min: 0, max: 65535 });
  });

  it('every sensor has a valid default range', () => {
    for (const sensor of MODE01_SENSORS) {
      const r = defaultRange(sensor);
      expect(Number.isFinite(r.min) && Number.isFinite(r.max) && r.min < r.max).toBe(true);
    }
  });

  it('prefers a saved range', () => {
    expect(resolveRange(rpm, newTile('engine.rpm'))).toEqual({ min: 0, max: 8000 });
    expect(resolveRange(rpm, { range: { min: 0, max: 7000 } })).toEqual({ min: 0, max: 7000 });
  });

  it('places a value on the range, clamped, and places nothing when there is no number', () => {
    const r = { min: 0, max: 8000 };
    expect(fraction(4000, r)).toBe(0.5);
    expect(fraction(-50, r)).toBe(0);
    expect(fraction(9000, r)).toBe(1);
    expect(fraction(null, r)).toBeNull();
    expect(fraction(NaN, r)).toBeNull();
    expect(outsideRange(9000, r)).toBe(true);
    expect(outsideRange(8000, r)).toBe(false);
    expect(outsideRange(null, r)).toBe(false);
  });

  it('converts a typed range back to the sensor unit, for every unit system', () => {
    expect(fromDisplayValue('°C', 212, 'imperial')).toBeCloseTo(100, 9);
    expect(fromDisplayValue('km/h', 60, 'imperial')).toBeCloseTo(96.56064, 5);
    expect(fromDisplayValue('kPa', 14.503773773, 'imperial')).toBeCloseTo(100, 6);
    expect(fromDisplayValue('rpm', 3000, 'imperial')).toBe(3000);
    for (const unit of ['°C', 'km/h', 'kPa', 'rpm', 'V']) {
      for (const system of ['metric', 'imperial'] as const) {
        expect(fromDisplayValue(unit, toDisplayValue(unit, 77, system), system)).toBeCloseTo(77, 9);
      }
    }
  });

  it('writes the ends of a range in the units people see', () => {
    const r = defaultRange(coolant);
    expect(rangeEndText('°C', r.min, r, 'metric')).toBe('40 °C');
    expect(rangeEndText('°C', r.max, r, 'imperial')).toBe('248 °F');
    expect(displayUnit('km/h', 'imperial')).toBe('mph');
    const narrow = { min: 8, max: 16 };
    expect(rangeEndText('V', 8, narrow, 'metric')).toBe('8.0 V');
  });

  it('reads typed numbers strictly', () => {
    expect(parseNumber('1.5')).toBe(1.5);
    expect(parseNumber(' 1,5 ')).toBe(1.5);
    expect(parseNumber('-20')).toBe(-20);
    expect(parseNumber('')).toBeNull();
    expect(parseNumber('abc')).toBeNull();
    expect(parseNumber('1e3')).toBeNull();
    expect(parseNumber('1.2.3')).toBeNull();
  });
});
