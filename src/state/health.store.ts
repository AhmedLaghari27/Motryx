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
export type ReadContext = { vehicleId: string; vehicleName: string | null; simulated: boolean };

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
  recordRead: (report: DiagnosticReport, readAt: number, context?: ReadContext | null) => Promise<void>;
  clearCodeHistory: () => Promise<boolean>;
  saveRecord: (input: MaintenanceInput, existing?: MaintenanceRecord, vehicleId?: string) => Promise<{ ok: true } | { ok: false; message: string }>;
  removeRecord: (id: string) => Promise<boolean>;
  /** Forget what is in memory (after all data is erased). */
  clear: () => void;
  flush: () => Promise<void>;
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
  let pendingRead: Promise<void> = Promise.resolve();

  const reload = async (vehicleId: string) => {
    const mine = ++latestLoad;
    const include = get().includeSimulated;
    try {
      const db = await getDatabase();
      const [reads, records, stats] = await Promise.all([
        listDiagnosticReads(db, vehicleId, include),
        listMaintenance(db, vehicleId),
        listSessionSensorStats(db, vehicleId, include),
      ]);
      if (mine !== latestLoad) return; // a newer load is already on its way
      set({ status: 'ready', vehicleId, reads, records, stats, loadedAt: Date.now() });
    } catch (error) {
      if (mine === latestLoad) {
        console.warn('Could not load vehicle health', error);
        set({ status: 'error' });
      }
    }
  };

  return {
    ...empty(),
    includeSimulated: false,
    codeSave: null,
    loadedAt: 0,

    load: async (vehicleId) => {
      set({ status: 'loading', vehicleId, reads: [], records: [], stats: [] });
      await reload(vehicleId);
    },

    setIncludeSimulated: async (includeSimulated) => {
      set({ includeSimulated });
      const { vehicleId } = get();
      if (vehicleId) await get().load(vehicleId);
    },

    recordRead: (report, readAt, context) => {
      const job = (async () => {
      if (!usePreferencesStore.getState().prefs.keepCodeHistory) return void set({ codeSave: 'off' });
      const { activeId, vehicles } = useVehicleStore.getState();
      const vehicle = vehicles.find((v) => v.id === activeId);
      const captured = context === undefined ? (vehicle ? { vehicleId: vehicle.id, vehicleName: vehicle.nickname, simulated: useConnectionStore.getState().target?.simulated === true } : null) : context;
      if (!captured) return void set({ codeSave: 'no-vehicle' });
      try {
        const read = readFromReport(report, {
          id: newId('dtc'),
          ...captured,
          readAt,
        });
        await saveDiagnosticRead(await getDatabase(), read);
        set({ codeSave: 'saved' });
        if (get().vehicleId === captured.vehicleId) await reload(captured.vehicleId);
      } catch (error) {
        console.warn('Could not save the code reading', error);
        set({ codeSave: 'failed' });
      }
      })();
      pendingRead = Promise.all([pendingRead, job]).then(() => undefined);
      return job;
    },

    flush: () => pendingRead,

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

    saveRecord: async (input, existing, requestedVehicleId) => {
      const vehicleId = requestedVehicleId ?? get().vehicleId;
      if (!vehicleId) return { ok: false, message: 'Choose a vehicle first.' };
      if (existing && existing.vehicleId !== vehicleId) return { ok: false, message: 'This record belongs to another vehicle.' };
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
      set({ ...empty(), codeSave: null, includeSimulated: false, loadedAt: 0 });
    },
  };
});
