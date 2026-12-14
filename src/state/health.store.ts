import { create } from 'zustand';
import { readFromReport } from '@/core/health/dtcHistory';
import { validateMaintenance, todayISO, type MaintenanceInput } from '@/core/health/maintenance';
import type { DiagnosticRead, MaintenanceRecord, SessionSensorStat } from '@/core/health/types';
import type { DiagnosticReport } from '@/core/obd/diagnostics/session';
import { getDatabase } from '@/data/database/database';
import {
  deleteDiagnosticHistory,
  deleteMaintenance,
  listDiagnosticReads,
  listMaintenance,
  listSessionSensorStats,
  saveDiagnosticRead,
  saveMaintenance,
} from '@/data/repositories/healthRepository';
import { newId } from '@/utils/id';
import { useConnectionStore } from './connection.store';
import { usePreferencesStore } from './preferences.store';
import { useVehicleStore } from './vehicle.store';

/** What happened to the last reading of codes, so the Diagnostics screen can say so plainly. */
export type CodeSave = 'saved' | 'failed' | 'off' | 'no-vehicle' | null;

type HealthStore = {
  status: 'idle' | 'loading' | 'ready' | 'error';
  vehicleId: string | null;
  /** When the data was last read from the phone. Screens use it as "now" so they stay pure. */
  loadedAt: number;
  /** Simulator readings and sessions are hidden unless this is on */
  includeSimulated: boolean;
  reads: DiagnosticRead[];
  records: MaintenanceRecord[];
  stats: SessionSensorStat[];
  codeSave: CodeSave;
  load: (vehicleId: string) => Promise<void>;
  setIncludeSimulated: (include: boolean) => Promise<void>;
  /** Called after each successful reading of codes. Never throws. */
  recordRead: (report: DiagnosticReport, readAt: number) => Promise<void>;
  clearCodeHistory: () => Promise<boolean>;
  saveRecord: (input: MaintenanceInput, existing?: MaintenanceRecord) => Promise<{ ok: true } | { ok: false; message: string }>;
  removeRecord: (id: string) => Promise<boolean>;
  /** Forget what is in memory (after all data is erased). */
  clear: () => void;
};

const empty = () => ({
  status: 'idle' as HealthStore['status'],
  vehicleId: null as string | null,
  reads: [] as DiagnosticRead[],
  records: [] as MaintenanceRecord[],
  stats: [] as SessionSensorStat[],
});

export const useHealthStore = create<HealthStore>((set, get) => {
  let latestLoad = 0;

  const reload = async (vehicleId: string) => {
    const mine = ++latestLoad;
    const db = await getDatabase();
    const include = get().includeSimulated;
    const [reads, records, stats] = await Promise.all([
      listDiagnosticReads(db, vehicleId, include),
      listMaintenance(db, vehicleId),
      listSessionSensorStats(db, vehicleId, include),
    ]);
    if (mine !== latestLoad) return; // a newer load is already on its way
    set({ status: 'ready', vehicleId, reads, records, stats, loadedAt: Date.now() });
  };

  return {
    ...empty(),
    includeSimulated: false,
    codeSave: null,
    loadedAt: 0,

    load: async (vehicleId) => {
      set({ status: get().vehicleId === vehicleId && get().status === 'ready' ? 'ready' : 'loading', vehicleId });
      try {
        await reload(vehicleId);
      } catch (error) {
        console.warn('Could not load vehicle health', error);
        set({ status: 'error' });
      }
    },

    setIncludeSimulated: async (includeSimulated) => {
      set({ includeSimulated });
      const { vehicleId } = get();
      if (vehicleId) await get().load(vehicleId);
    },

    recordRead: async (report, readAt) => {
      if (!usePreferencesStore.getState().prefs.keepCodeHistory) return void set({ codeSave: 'off' });
      const { activeId, vehicles } = useVehicleStore.getState();
      const vehicle = vehicles.find((v) => v.id === activeId);
      if (!vehicle) return void set({ codeSave: 'no-vehicle' });
      try {
        const read = readFromReport(report, {
          id: newId('dtc'),
          vehicleId: vehicle.id,
          vehicleName: vehicle.nickname,
          readAt,
          simulated: useConnectionStore.getState().target?.simulated === true,
        });
        await saveDiagnosticRead(await getDatabase(), read);
        set({ codeSave: 'saved' });
        if (get().vehicleId === vehicle.id) await reload(vehicle.id);
      } catch (error) {
        console.warn('Could not save the code reading', error);
        set({ codeSave: 'failed' });
      }
    },

    clearCodeHistory: async () => {
      const { vehicleId } = get();
      if (!vehicleId) return false;
      try {
        await deleteDiagnosticHistory(await getDatabase(), vehicleId);
        await reload(vehicleId);
        return true;
      } catch (error) {
        console.warn('Could not delete code history', error);
        return false;
      }
    },

    saveRecord: async (input, existing) => {
      const { vehicleId } = get();
      if (!vehicleId) return { ok: false, message: 'Choose a vehicle first.' };
      const errors = validateMaintenance(input, todayISO(Date.now()));
      if (Object.keys(errors).length > 0) return { ok: false, message: 'Check the highlighted fields.' };
      const record: MaintenanceRecord = {
        id: existing?.id ?? newId('mnt'),
        vehicleId,
        kind: input.kind,
        title: input.title.replace(/\s+/g, ' ').trim(),
        doneOn: input.doneOn,
        odometerKm: input.odometerKm,
        notes: input.notes.trim(),
        nextDueOn: input.nextDueOn === '' ? null : input.nextDueOn,
        nextDueKm: input.nextDueKm,
        createdAt: existing?.createdAt ?? Date.now(),
      };
      try {
        await saveMaintenance(await getDatabase(), record);
        await reload(vehicleId);
        return { ok: true };
      } catch (error) {
        console.warn('Could not save the maintenance record', error);
        return { ok: false, message: 'Could not save. Try again.' };
      }
    },

    removeRecord: async (id) => {
      const { vehicleId } = get();
      try {
        await deleteMaintenance(await getDatabase(), id);
        if (vehicleId) await reload(vehicleId);
        return true;
      } catch (error) {
        console.warn('Could not delete the record', error);
        return false;
      }
    },

    clear: () => {
      latestLoad += 1;
      set({ ...empty(), codeSave: null });
    },
  };
});
