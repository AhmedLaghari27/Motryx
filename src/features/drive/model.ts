import type { Reading } from '@/types/telemetry';
import { pidStatus, type VehicleCapabilities } from '@/core/obd/discovery/capabilities';
import { getSensorById } from '@/core/obd/pid-registry/registry';
import { parseNumber } from '@/core/dashboard/gaugeRange';

export type SpeedSource = 'obd' | 'gps';
export function driveSensors(caps: VehicleCapabilities | null, source: SpeedSource): string[] {
  const ids = ['engine.rpm', ...(source === 'obd' ? ['vehicle.speed'] : []), 'temp.coolant'];
  if (caps && pidStatus(caps, 0x2f) === 'supported') ids.push('fuel.level');
  else if (caps && pidStatus(caps, 0x11) === 'supported') ids.push('throttle.position');
  return ids;
}
export function drivePids(caps: VehicleCapabilities | null, source: SpeedSource): number[] {
  return caps
    ? driveSensors(caps, source)
        .map((id) => getSensorById(id)!.pid)
        .filter((pid) => pidStatus(caps, pid) === 'supported')
    : [];
}
export function driveReading(
  id: string,
  latest: Reading | undefined,
  caps: VehicleCapabilities | null,
  connected: boolean,
  now: number,
  staleMs: number,
): { reading: Reading; waiting?: string } {
  const sensor = getSensorById(id)!;
  const support = caps ? pidStatus(caps, sensor.pid) : 'unknown';
  if (support === 'unsupported')
    return {
      reading: {
        sensorId: id,
        unit: sensor.unit,
        source: sensor.source,
        status: 'unsupported',
        value: null,
        timestamp: null,
      },
    };
  if (latest) {
    if (
      latest.status === 'live' &&
      (!connected || latest.timestamp === null || now - latest.timestamp > staleMs)
    )
      return { reading: { ...latest, status: 'stale' } };
    return { reading: latest };
  }
  return {
    reading: {
      sensorId: id,
      unit: sensor.unit,
      source: sensor.source,
      status: 'unknown',
      value: null,
      timestamp: null,
    },
    waiting: !connected
      ? 'Connect an adapter'
      : support === 'unknown'
        ? 'Checking support'
        : 'Waiting for a reading',
  };
}
export function parseRpmScale(
  maxText: string,
  redText: string,
): { max: number; red: number } | null {
  const max = parseNumber(maxText),
    red = parseNumber(redText);
  return max !== null &&
    red !== null &&
    Number.isFinite(max) &&
    max >= 1000 &&
    max <= 20000 &&
    red > 0 &&
    red < max
    ? { max, red }
    : null;
}
