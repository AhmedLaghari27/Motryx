import { create } from 'zustand';
import { busFor } from '@/core/obd/diagnostics/frames';
import { clearDiagnostics, readDiagnostics, type ClearResult, type DiagnosticReport } from '@/core/obd/diagnostics/session';
import type { ConnectionManager } from '@/core/obd/adapter/ConnectionManager';
import { useConnectionStore } from './connection.store';
import { useVehicleStore } from './vehicle.store';
import { useHealthStore } from './health.store';

type DiagnosticsStore = {
  busy: 'reading' | 'clearing' | null;
  report: DiagnosticReport | null;
  readAt: number | null;
  clearResult: ClearResult | null;
  problem: string | null;
  read: () => Promise<void>;
  clear: () => Promise<void>;
  reset: () => void;
};

const EMPTY = { busy: null, report: null, readAt: null, clearResult: null, problem: null } as const;

const PROBLEMS = {
  HEADERS_UNAVAILABLE: 'This adapter cannot show which control unit answered, so codes cannot be read safely.',
  RESTORE_FAILED: 'The adapter did not return to normal mode, so it was disconnected. Connect again.',
  PROTOCOL: 'Motryx could not tell which protocol this car uses. Reconnect and try again.',
  GENERAL: 'Reading did not finish. Check the connection and try again.',
} as const;

export const useDiagnosticsStore = create<DiagnosticsStore>((set, get) => {
  let generation = 0; // results from before a disconnect are discarded

  const context = () => {
    const manager: ConnectionManager | null = useConnectionStore.getState().manager;
    const client = manager?.getClient();
    if (!manager || !client) return null;
    return { manager, client, bus: busFor(manager.getSnapshot().info?.protocolNumber ?? null) };
  };

  const run = async (kind: 'reading' | 'clearing') => {
    const current = context();
    if (!current || get().busy) return;
    const { manager, client, bus } = current;
    if (!bus) {
      set({ problem: PROBLEMS.PROTOCOL });
      return;
    }
    const { activeId, vehicles } = useVehicleStore.getState();
    const vehicle = vehicles.find(v => v.id === activeId);
    const historyContext = vehicle ? { vehicleId: vehicle.id, vehicleName: vehicle.nickname, simulated: useConnectionStore.getState().target?.simulated === true } : null;
    const mine = ++generation;
    useHealthStore.setState({ codeSave: null });
    set({ busy: kind, problem: null, clearResult: null });
    try {
      if (kind === 'clearing') {
        const cleared = await clearDiagnostics(client, bus);
        if (mine !== generation) return;
        if (!cleared.ok) return await fail(manager, cleared.error);
        set({ clearResult: cleared.value, report: null, readAt: null });
      }
      // Always read again after clearing, so the screen shows what the car says now.
      const result = await readDiagnostics(client, bus);
      if (mine !== generation) return;
      if (!result.ok) return await fail(manager, result.error);
      const readAt = Date.now();
      set({ busy: null, report: result.value, readAt });
      void useHealthStore.getState().recordRead(result.value, readAt, historyContext); // never throws; reports its own outcome
    } catch {
      if (mine === generation) set({ busy: null, problem: PROBLEMS.GENERAL });
    }
  };

  const fail = async (manager: ConnectionManager, error: 'HEADERS_UNAVAILABLE' | 'RESTORE_FAILED') => {
    if (error === 'RESTORE_FAILED') await manager.disconnect();
    set({ busy: null, report: null, readAt: null, problem: PROBLEMS[error] });
  };

  return {
    ...EMPTY,
    read: () => run('reading'),
    clear: () => run('clearing'),
    reset: () => {
      generation += 1;
      set(EMPTY);
    },
  };
});

// Results belong to one connection: drop them when it ends.
useConnectionStore.subscribe((s, previous) => {
  if (previous.state === 'connected' && s.state !== 'connected') {
    const { problem } = useDiagnosticsStore.getState();
    useDiagnosticsStore.getState().reset();
    if (problem) useDiagnosticsStore.setState({ problem });
  }
});
