import type { SensorDef } from '@/core/obd/pid-registry/registry';
import { convertForDisplay, formatNumber, type UnitSystem } from '@/utils/units';
import type { TileConfig, TileRange } from './model';

/**
 * Starting ranges for gauges, in canonical units. They are only a drawing scale: they say nothing
 * about what is normal or safe for any car. Sensors not listed use the registry's plausible limits.
 */
const DEFAULT_RANGES: Record<string, TileRange> = {
  'engine.rpm': { min: 0, max: 8000 },
  'vehicle.speed': { min: 0, max: 240 },
  'temp.coolant': { min: 40, max: 120 },
  'temp.oil': { min: 40, max: 150 },
  'temp.intake': { min: -20, max: 80 },
  'temp.ambient': { min: -20, max: 50 },
  'pressure.map': { min: 0, max: 250 },
  'pressure.fuel': { min: 0, max: 600 },
  'pressure.baro': { min: 60, max: 110 },
  'air.maf': { min: 0, max: 300 },
  'electrical.ecu.voltage': { min: 8, max: 16 },
  'fuel.rate': { min: 0, max: 60 },
};

export function defaultRange(sensor: SensorDef): TileRange {
  return DEFAULT_RANGES[sensor.id] ?? { min: sensor.min, max: sensor.max };
}

/** The range a gauge draws against: the saved one, or the sensor's default. */
export function resolveRange(sensor: SensorDef, tile: Pick<TileConfig, 'range'>): TileRange {
  return tile.range ?? defaultRange(sensor);
}

/** 0..1 position of a value on its range, clamped. Null when there is no number to place. */
export function fraction(value: number | null, range: TileRange): number | null {
  if (value === null || !Number.isFinite(value)) return null;
  return Math.min(1, Math.max(0, (value - range.min) / (range.max - range.min)));
}

/** True when the value lies outside the drawn range, so the dial is pinned at an end. */
export function outsideRange(value: number | null, range: TileRange): boolean {
  return value !== null && Number.isFinite(value) && (value < range.min || value > range.max);
}

/**
 * Display unit conversions are all linear, so the inverse needs no per-unit code: read the line off
 * two points. Used to let people type a range in the units they see.
 */
export function toDisplayValue(unit: string, value: number, system: UnitSystem): number {
  return convertForDisplay(unit, value, system).value;
}

export function fromDisplayValue(unit: string, shown: number, system: UnitSystem): number {
  const at0 = convertForDisplay(unit, 0, system).value;
  const at1 = convertForDisplay(unit, 1, system).value;
  return (shown - at0) / (at1 - at0);
}

export function displayUnit(unit: string, system: UnitSystem): string {
  return convertForDisplay(unit, 0, system).unit;
}

/** "8000 rpm", "104 °F": one end of a range as people see it. Narrow ranges keep a decimal. */
export function rangeEndText(unit: string, canonical: number, range: TileRange, system: UnitSystem): string {
  const narrow = range.max - range.min < 20;
  const shown = formatNumber(toDisplayValue(unit, canonical, system), narrow ? 1 : 0);
  return `${shown} ${displayUnit(unit, system)}`.trim();
}

/** "1,5" and "1.5" both work; anything that is not a plain number is refused. */
export function parseNumber(text: string): number | null {
  const clean = text.trim().replace(',', '.');
  if (!/^-?\d+(\.\d+)?$/.test(clean)) return null;
  return Number(clean);
}
