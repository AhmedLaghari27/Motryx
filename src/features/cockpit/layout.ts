import { pidStatus, type PidStatus, type VehicleCapabilities } from '@/core/obd/discovery/capabilities';
import { getSensorById, type SensorDef } from '@/core/obd/pid-registry/registry';

export type CockpitTile = {
  sensor: SensorDef;
  /** null until this car has said what it supports */
  availability: PidStatus | null;
  wide: boolean;
};

/** The saved sensors in their saved order. Ids this version no longer knows are skipped. */
export function buildTiles(
  dashboard: readonly string[],
  wide: readonly string[],
  capabilities: VehicleCapabilities | null,
): CockpitTile[] {
  return dashboard.flatMap((id) => {
    const sensor = getSensorById(id);
    if (!sensor) return [];
    const availability = capabilities ? pidStatus(capabilities, sensor.pid) : null;
    return [{ sensor, availability, wide: wide.includes(id) }];
  });
}

/** Two columns on a portrait phone, four when there is room (landscape, tablet). */
export function columnsFor(width: number): number {
  return width >= 600 ? 4 : 2;
}

export function tileWidth(containerWidth: number, wide: boolean, gap: number): number {
  const columns = columnsFor(containerWidth);
  const single = Math.floor((containerWidth - gap * (columns - 1)) / columns);
  return wide ? single * 2 + gap : single;
}

/** Why a tile has no reading yet, in words. */
export function waitingText(connected: boolean, availability: PidStatus | null): string {
  if (!connected) return 'Not connected';
  if (availability === null) return 'Checking supported sensors';
  if (availability === 'unknown') return 'Support unknown for this car';
  return 'Waiting for the first reading';
}
