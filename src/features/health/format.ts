import { dayKey } from '@/core/health/dtcHistory';
import type { Format } from '@/core/health/report';
import { getSensorById } from '@/core/obd/pid-registry/registry';
import { convertForDisplay, formatNumber, type UnitSystem } from '@/utils/units';

const KM_PER_MILE = 1.609344;

/** A distance stored in kilometres, written in the person's units. */
export function distanceText(km: number, system: UnitSystem): string {
  return system === 'imperial' ? `${formatNumber(km / KM_PER_MILE, 0)} mi` : `${formatNumber(km, 0)} km`;
}

export const kmToDisplay = (km: number, system: UnitSystem) => (system === 'imperial' ? km / KM_PER_MILE : km);
export const displayToKm = (shown: number, system: UnitSystem) => (system === 'imperial' ? shown * KM_PER_MILE : shown);
export const distanceUnit = (system: UnitSystem) => (system === 'imperial' ? 'mi' : 'km');

/** 'screen' dates follow the phone's language; 'export' dates are YYYY-MM-DD so a spreadsheet sorts them. */
export function makeFormat(system: UnitSystem, mode: 'screen' | 'export' = 'screen'): Format {
  return {
    date: (ms) => (mode === 'export' ? dayKey(ms) : new Date(ms).toLocaleDateString()),
    distanceKm: (km) => distanceText(km, system),
    sensorLabel: (id) => getSensorById(id)?.label ?? id,
    sensorValue: (id, canonical) => {
      const sensor = getSensorById(id);
      if (!sensor) return formatNumber(canonical, 1);
      const shown = convertForDisplay(sensor.unit, canonical, system);
      return `${formatNumber(shown.value, sensor.decimals)} ${shown.unit}`.trim();
    },
  };
}

/** The unit a sensor's recorded values are in, for a CSV that stays in recorded units. */
export const sensorUnit = (id: string): string => getSensorById(id)?.unit ?? '';
