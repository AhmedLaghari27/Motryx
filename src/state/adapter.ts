import { ConnectionManager } from '@/core/obd/adapter/ConnectionManager';
import { BleTransport } from '@/core/obd/transports/BleTransport';
import { ClassicTransport } from '@/core/obd/transports/ClassicTransport';
import { getBleManager, getClassicManager } from '@/core/obd/transports/native';
import { RoutingTransport } from '@/core/obd/transports/RoutingTransport';
import { useConnectionStore } from './connection.store';
import { usePreferencesStore } from './preferences.store';

let adapter: ConnectionManager | null = null;

/** The app's one real adapter connection. Null when this build has no Bluetooth (Expo Go). */
function getAdapter(): ConnectionManager | null {
  if (adapter) return adapter;
  const ble = getBleManager();
  const classic = getClassicManager();
  if (!ble && !classic) return null;
  const transport = new RoutingTransport({
    ...(ble ? { ble: new BleTransport(ble) } : {}),
    ...(classic ? { classic: new ClassicTransport(classic) } : {}),
  });
  const manager = new ConnectionManager(transport);
  manager.subscribe((s) => {
    if (s.state === 'connected' && s.target && (s.target.kind === 'ble' || s.target.kind === 'classic')) {
      usePreferencesStore.getState().setLastAdapter({ id: s.target.id, name: s.target.name, kind: s.target.kind });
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
