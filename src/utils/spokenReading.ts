import type { Reading } from '@/types/telemetry';
import { describeReading, formatAge } from './readingDisplay';

const spokenUnits: Record<string, string> = {
  rpm: 'revolutions per minute',
  'km/h': 'kilometres per hour',
  mph: 'miles per hour',
  '°C': 'degrees Celsius',
  '°F': 'degrees Fahrenheit',
  '%': 'percent',
  kPa: 'kilopascals',
  psi: 'pounds per square inch',
  V: 'volts',
  'g/s': 'grams per second',
};

/** Uses the displayed reading, so spoken units and values cannot disagree with the dial. */
export function spokenReading(
  label: string,
  reading: Reading,
  now: number,
  waiting?: string,
  decimals = 0,
): string {
  const view = describeReading(reading, now, decimals);
  const name = reading.sensorId === 'engine.rpm' ? 'Engine speed' : label;
  const valid =
    !waiting &&
    ['live', 'stale'].includes(reading.status) &&
    (typeof reading.value === 'string' ? reading.value.length > 0 : Number.isFinite(reading.value));
  const source = /simulat/i.test(reading.source)
    ? `from ${reading.source}`
    : /^OBD/i.test(reading.source)
      ? `from the vehicle (${reading.source})`
      : /GPS/i.test(reading.source)
        ? `from GPS (${reading.source})`
        : `from ${reading.source}`;
  const freshness =
    reading.timestamp === null ? 'freshness unknown' : formatAge(now - reading.timestamp);
  return [
    name,
    valid ? view.valueText : 'no reading',
    spokenUnits[reading.unit] ?? reading.unit,
    waiting ? `unknown, ${waiting}` : view.statusLabel.toLowerCase(),
    source,
    freshness,
    reading.status === 'error' ? view.detail : null,
  ]
    .filter(Boolean)
    .join(', ');
}
