import { useMemo } from 'react';
import { summarizeDtcHistory } from '@/core/health/dtcHistory';
import { dueItems, latestOdometer, todayISO } from '@/core/health/maintenance';
import { buildTrends } from '@/core/health/trends';
import type { ReportInput } from '@/core/health/report';
import { useHealthStore } from '@/state/health.store';
import { usePreferencesStore } from '@/state/preferences.store';
import { useVehicleStore } from '@/state/vehicle.store';
import { makeFormat } from './format';

/** Everything the health screens show, worked out from what is saved. Nothing here is stored. */
export function useHealthView() {
  const { reads, records, stats, includeSimulated, vehicleId, loadedAt } = useHealthStore();
  const system = usePreferencesStore((s) => s.prefs.unitSystem);
  const vehicle = useVehicleStore((s) => s.vehicles.find((v) => v.id === vehicleId) ?? null);

  return useMemo(() => {
    const now = loadedAt;
    const today = todayISO(now);
    const odometer = latestOdometer(records);
    const input: ReportInput = {
      vehicleName: vehicle?.nickname ?? 'Vehicle',
      generatedAt: now,
      today,
      includeSimulated,
      codes: summarizeDtcHistory(reads),
      records,
      due: dueItems(records, today),
      odometer,
      trends: buildTrends(stats),
    };
    return { input, system, format: makeFormat(system), exportFormat: makeFormat(system, 'export'), reads, records, stats, vehicle };
  }, [reads, records, stats, includeSimulated, system, vehicle, loadedAt]);
}
