import type { BleManagerLike } from './nativeTypes';

let manager: BleManagerLike | null = null;

/**
 * The app's single BLE manager, or null when this build has no Bluetooth module (Expo Go).
 * Loaded lazily so a missing module is a clear message, not a crash.
 */
export function getBleManager(): BleManagerLike | null {
  if (manager) return manager;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { BleManager } = require('react-native-ble-plx') as typeof import('react-native-ble-plx');
    manager = new BleManager() as unknown as BleManagerLike;
    return manager;
  } catch {
    return null;
  }
}
