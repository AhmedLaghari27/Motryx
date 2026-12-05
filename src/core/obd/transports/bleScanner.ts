import { mapBleError, waitForBleReady } from './blePlan';
import type { BleManagerLike } from './nativeTypes';
import type { TransportError } from './Transport';

export type FoundDevice = { id: string; name: string; rssi: number | null; likelyAdapter: boolean };

const ADAPTER_NAME = /obd|elm|vlink|v-?link|vgate|icar|veepeak|carista|konnwei|viecar/i;

/** Likely adapters first, then the strongest signal. A name is only a hint, so nothing is hidden. */
export function sortDevices(devices: FoundDevice[]): FoundDevice[] {
  return [...devices].sort(
    (a, b) => Number(b.likelyAdapter) - Number(a.likelyAdapter) || (b.rssi ?? -999) - (a.rssi ?? -999),
  );
}

/** Starts a scan and returns a function that stops it. Unnamed devices are skipped. */
export async function startBleScan(
  manager: BleManagerLike,
  onDevices: (devices: FoundDevice[]) => void,
  onError: (error: TransportError) => void,
): Promise<() => void> {
  await waitForBleReady(manager);
  const found = new Map<string, FoundDevice>();
  let stopped = false;
  const stop = () => {
    if (stopped) return;
    stopped = true;
    manager.stopDeviceScan();
  };

  manager.startDeviceScan(null, { allowDuplicates: false }, (error, device) => {
    if (stopped) return;
    if (error) {
      stop();
      onError(mapBleError(error));
      return;
    }
    const name = device?.name ?? device?.localName;
    if (!device || !name) return;
    found.set(device.id, { id: device.id, name, rssi: device.rssi ?? null, likelyAdapter: ADAPTER_NAME.test(name) });
    onDevices(sortDevices([...found.values()]));
  });
  return stop;
}
