import { ConnectionManager } from '@/core/obd/adapter/ConnectionManager';
import { BleTransport } from '@/core/obd/transports/BleTransport';
import { getBleManager } from '@/core/obd/transports/native';
import { useConnectionStore } from './connection.store';
import { usePreferencesStore } from './preferences.store';

let adapter: ConnectionManager | null = null;

/** The app's one real adapter connection. Null when this build has no Bluetooth (Expo Go). */
function getAdapter(): ConnectionManager | null {
  if (adapter) return adapter;
  const ble = getBleManager();
  if (!ble) return null;
  const manager = new ConnectionManager(new BleTransport(ble));
  manager.subscribe((s) => {
    if (s.state === 'connected' && s.target) {
      usePreferencesStore.getState().setLastAdapter({ id: s.target.id, name: s.target.name });
    }
  });
  adapter = manager;
  return manager;
}

/** Makes the real adapter the active one and returns it. */
export function activateRealAdapter(): ConnectionManager | null {
  const manager = getAdapter();
  if (manager) useConnectionStore.getState().attach(manager);
  return manager;
}
