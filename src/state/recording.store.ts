import { create } from 'zustand';
import { SessionRecorder, type RecorderStatus } from '@/core/recording/SessionRecorder';
import { pidStatus } from '@/core/obd/discovery/capabilities';
import { getSensorById } from '@/core/obd/pid-registry/registry';
import { poller, telemetry } from '@/core/telemetry/instances';
import { getDatabase } from '@/data/database/database';
import {
  appendSamples,
  closeInterruptedSessions,
  createSession,
  finishSession,
} from '@/data/repositories/sessionRepository';
import { newId } from '@/utils/id';
import { useConnectionStore } from './connection.store';
import { useDiscoveryStore } from './discovery.store';
import { selectActiveSensorIds, useDashboardStore } from './dashboard.store';
import { useVehicleStore } from './vehicle.store';

const OWNER = 'recording';
let startGeneration = 0;

const recorder = new SessionRecorder({
  telemetry,
  setInterest: (pids) => poller.setInterest(OWNER, pids, 'foreground'),
  clearInterest: () => poller.clearInterest(OWNER),
  sink: {
    create: async (s) => createSession(await getDatabase(), s),
    append: async (id, samples) => appendSamples(await getDatabase(), id, samples),
    finish: async (id, endedAt, reason) => finishSession(await getDatabase(), id, endedAt, reason),
  },
});

type RecordingStore = {
  status: RecorderStatus;
  /** Why recording could not start, in words */
  problem: string | null;
  start: () => Promise<void>;
  stop: () => Promise<void>;
};

export const useRecordingStore = create<RecordingStore>((set) => {
  recorder.subscribe(() => set({ status: recorder.getStatus() }));

  return {
    status: recorder.getStatus(),
    problem: null,

    start: async () => {
      const generation = ++startGeneration;
      const connection = useConnectionStore.getState();
      const capabilities = useDiscoveryStore.getState().capabilities;
      if (connection.state !== 'connected' || !capabilities) {
        set({ problem: 'Connect to your car first.' });
        return;
      }
      const chosen = selectActiveSensorIds(useDashboardStore.getState()).filter((id) => {
        const sensor = getSensorById(id);
        return sensor !== null && pidStatus(capabilities, sensor.pid) === 'supported';
      });
      if (chosen.length === 0) {
        set({ problem: 'Add supported sensors to your cockpit first. Those are the ones that get recorded.' });
        return;
      }

      const vehicles = useVehicleStore.getState();
      const vehicle = vehicles.vehicles.find((v) => v.id === vehicles.activeId) ?? null;
      set({ problem: null });
      try {
        // Anything still open from an earlier run was cut off, so close it at its last sample.
        await closeInterruptedSessions(await getDatabase(), null);
      } catch {
        // Not fatal: recording can still start.
      }
      if (generation !== startGeneration) return;
      const started = await recorder.start(
        {
          id: newId('ses'),
          vehicleId: vehicle?.id ?? null,
          vehicleName: vehicle?.nickname ?? null,
          adapterName: connection.target?.name ?? null,
          simulated: connection.target?.simulated === true,
        },
        chosen,
      );
      if (!started) set({ problem: recorder.getStatus().error ?? 'Recording did not start.' });
    },

    stop: () => { startGeneration += 1; return recorder.stop('stopped'); },
  };
});

// A lost link ends the recording once reconnecting has given up or the person disconnected.
// While reconnecting, readings go stale and are simply not recorded.
useConnectionStore.subscribe((s) => {
  if (s.state === 'idle' || s.state === 'disconnected' || s.state === 'error') {
    startGeneration += 1;
    void recorder.stop('disconnected');
  }
});

/** Id of the session being recorded now, so lists can leave it alone. */
export const activeSessionId = (): string | null => {
  const { active, sessionId } = recorder.getStatus();
  return active ? sessionId : null;
};

// A recording owns the selected page's sensors. Do not keep polling an old page after an edit/switch.
useDashboardStore.subscribe((state, previous) => {
  if (selectActiveSensorIds(state).join('\0') === selectActiveSensorIds(previous).join('\0')) return;
  startGeneration += 1;
  void recorder.stop('stopped');
});
