import { Platform } from 'react-native';
import type { BleManagerLike, ClassicManagerLike } from './nativeTypes';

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

let classic: ClassicManagerLike | null | undefined;

/**
 * Classic Bluetooth (Android only), or null on iPhone and in builds without the native module.
 */
export function getClassicManager(): ClassicManagerLike | null {
  if (classic !== undefined) return classic;
  classic = null;
  if (Platform.OS !== 'android') return classic;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { NativeModules } = require('react-native') as typeof import('react-native');
    if (!NativeModules.RNBluetoothClassic) return classic;
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    classic = (require('react-native-bluetooth-classic') as { default: unknown }).default as ClassicManagerLike;
  } catch {
    classic = null;
  }
  return classic;
}
