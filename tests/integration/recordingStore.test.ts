import { ConnectionManager } from '@/core/obd/adapter/ConnectionManager';
import { poller } from '@/core/telemetry/instances';
import { getSession, getSessionStats, listSessions } from '@/data/repositories/sessionRepository';
import { SimulatedElm327Transport } from '@/dev/SimulatedElm327Transport';
import { useConnectionStore } from '@/state/connection.store';
import { useDiscoveryStore } from '@/state/discovery.store';
import { useDashboardStore } from '@/state/dashboard.store';
import { setCockpit } from '../helpers/dashboard';
import { useRecordingStore } from '@/state/recording.store';
import { wait } from '../helpers/connection';
import { createMigratedDb } from '../helpers/sqlDb';

let mockDb: unknown;
jest.mock('@/data/database/database', () => ({ getDatabase: async () => mockDb }));
jest.mock('@/data/kvStorage', () => ({
  kvStorage: { getItem: async () => null, setItem: async () => undefined, removeItem: async () => undefined },
}));

async function until(check: () => boolean, ms = 4000) {
  const start = Date.now();
  while (!check()) {
    if (Date.now() - start > ms) throw new Error('Timed out waiting for condition');
    await wait(5);
  }
}

const target = { id: 'sim', name: 'Simulated', kind: 'ble', simulated: true } as const;

describe('recording from the simulator into SQLite', () => {
  it('saves only real readings of the cockpit sensors, and ends when the adapter disconnects', async () => {
    const db = await createMigratedDb();
    mockDb = db;
    setCockpit(['engine.rpm', 'temp.coolant']);

    const sim = new SimulatedElm327Transport({ liveValues: true, chunkSize: 6 });
    const manager = new ConnectionManager(sim, { backoffMs: [5, 5], timeouts: { reset: 40, at: 40, probe: 60, query: 40 } });
    useConnectionStore.getState().attach(manager);

    // Nothing to record before the car has been checked.
    await useRecordingStore.getState().start();
    expect(useRecordingStore.getState().problem).toMatch(/Connect/);

    await manager.connect(target);
    await until(() => useDiscoveryStore.getState().status === 'ready');
    await useRecordingStore.getState().start();
    expect(useRecordingStore.getState().status.active).toBe(true);
    expect(poller.getActive().get(0x0c)).toBe('foreground'); // polled although no screen shows it

    await wait(700);
    await useRecordingStore.getState().stop();

    const [session] = await listSessions(db, true);
    expect(session).toMatchObject({ simulated: true, adapterName: 'Simulated', endReason: 'stopped' });
    const stats = await getSessionStats(db, session!.id);
    expect(stats.map((s) => s.sensorId)).toEqual(['engine.rpm', 'temp.coolant']);
    expect(stats[0]?.min).toBeGreaterThanOrEqual(900);
    expect(stats[1]).toMatchObject({ min: 90, max: 90 });
    expect(poller.getActive().size).toBe(0);

    await useRecordingStore.getState().start();
    useDashboardStore.getState().addPage();
    await useRecordingStore.getState().stop();
    expect(poller.getActive().size).toBe(0);
    setCockpit(['engine.rpm', 'temp.coolant']);

    // Recording again, then pulling the plug ends it, keeping what was saved.
    await useRecordingStore.getState().start();
    await wait(500);
    await manager.disconnect();
    await until(() => !useRecordingStore.getState().status.active);
    const sessions = await listSessions(db, true);
    expect(sessions).toHaveLength(3);
    expect(await getSession(db, sessions[0]!.id)).toMatchObject({ endReason: 'disconnected' });
    useConnectionStore.getState().detach();
  });
});

afterEach(async () => {
 await useRecordingStore.getState().stop();
 await useConnectionStore.getState().manager?.disconnect();
 useConnectionStore.getState().detach();
 await poller.stop();
});
