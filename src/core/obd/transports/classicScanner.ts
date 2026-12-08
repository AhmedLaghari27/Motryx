import { mapClassicError } from './classicPlan';
import { sortDevices, type FoundDevice } from './bleScanner';
import type { ClassicManagerLike } from './nativeTypes';

/**
 * Classic adapters are paired in the phone's Bluetooth settings, so there is nothing to scan:
 * the list is the phone's paired devices. Names are only a hint, so nothing is hidden.
 */
export async function listPairedDevices(manager: ClassicManagerLike): Promise<FoundDevice[]> {
  try {
    if (!(await manager.isBluetoothEnabled())) {
      throw Object.assign(new Error('Bluetooth is turned off'), { code: 'BLUETOOTH_NOT_ENABLED' });
    }
    const paired = await manager.getBondedDevices();
    const devices = paired.map((d) => {
      const name = d.name?.trim() || d.address;
      return { id: d.address, name, rssi: null, likelyAdapter: ADAPTER_NAME.test(name) };
    });
    return sortDevices(devices);
  } catch (error) {
    throw mapClassicError(error);
  }
}

const ADAPTER_NAME = /obd|elm|vlink|v-?link|vgate|icar|veepeak|carista|konnwei|viecar/i;
