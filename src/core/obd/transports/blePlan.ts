import type { BleCharacteristicLike, BleErrorLike, BleManagerLike } from './nativeTypes';
import { TransportError } from './Transport';

export type BleServiceInfo = { uuid: string; characteristics: BleCharacteristicLike[] };

export type SerialChannel = {
  serviceUuid: string;
  notifyUuid: string;
  writeUuid: string;
  withResponse: boolean;
};

/** "0000fff0-0000-1000-8000-00805f9b34fb" becomes "fff0"; vendor UUIDs are only lower-cased. */
export function shortUuid(uuid: string): string {
  const lower = uuid.toLowerCase();
  const match = /^0000([0-9a-f]{4})-0000-1000-8000-00805f9b34fb$/.exec(lower);
  return match?.[1] ?? lower;
}

/** Serial services common on BLE OBD adapters, tried first. */
const KNOWN_SERVICES = [
  'fff0',
  'ffe0',
  '18f0',
  '49535343-fe7d-4ae5-8fa9-9fafd205e455', // Microchip/ISSC transparent UART
  '6e400001-b5a3-f393-e0a9-e50e24dcca9e', // Nordic UART
];

/** Standard services that are never a serial link (generic access, battery, device info...). */
const IGNORED_SERVICES = ['1800', '1801', '180a', '180f'];

const canListen = (c: BleCharacteristicLike) => c.isNotifiable || c.isIndicatable;
const canWrite = (c: BleCharacteristicLike) => c.isWritableWithResponse || c.isWritableWithoutResponse;

/**
 * Finds the pair of characteristics that behaves like a serial port. Adapters disagree on UUIDs,
 * so known layouts go first and any other vendor service with notify + write is accepted.
 * Whether it really is an ELM327 is proven afterwards by the setup commands.
 */
export function pickSerialChannel(services: BleServiceInfo[]): SerialChannel | null {
  const rank = (s: BleServiceInfo) => {
    const index = KNOWN_SERVICES.indexOf(shortUuid(s.uuid));
    return index === -1 ? KNOWN_SERVICES.length : index;
  };
  const candidates = services
    .filter((s) => !IGNORED_SERVICES.includes(shortUuid(s.uuid)))
    .sort((a, b) => rank(a) - rank(b));

  for (const service of candidates) {
    const notify = service.characteristics.find(canListen);
    if (!notify) continue;
    // Prefer a separate write characteristic; some adapters use one for both directions.
    const write =
      service.characteristics.find((c) => c !== notify && canWrite(c)) ?? (canWrite(notify) ? notify : null);
    if (!write) continue;
    return {
      serviceUuid: service.uuid,
      notifyUuid: notify.uuid,
      writeUuid: write.uuid,
      withResponse: !write.isWritableWithoutResponse,
    };
  }
  return null;
}

/** Right after startup the state is briefly "Unknown", so wait for a real answer before judging. */
export async function waitForBleReady(manager: BleManagerLike, timeoutMs = 3000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  let state = await manager.state();
  while ((state === 'Unknown' || state === 'Resetting') && Date.now() < deadline) {
    await new Promise<void>((resolve) => setTimeout(resolve, 100));
    state = await manager.state();
  }
  assertBleReady(state);
}

/** Throws unless Bluetooth is ready to use. */
export function assertBleReady(state: string): void {
  if (state === 'PoweredOn') return;
  if (state === 'Unauthorized') throw new TransportError('PERMISSION_DENIED', 'Bluetooth access is not allowed');
  if (state === 'PoweredOff') throw new TransportError('UNAVAILABLE', 'Bluetooth is turned off');
  if (state === 'Unsupported') throw new TransportError('UNAVAILABLE', 'This phone has no Bluetooth LE');
  throw new TransportError('UNAVAILABLE', 'Bluetooth is not ready');
}

/** react-native-ble-plx error codes, as defined in its BleError.js. */
export function mapBleError(error: unknown): TransportError {
  if (error instanceof TransportError) return error;
  const e = (error ?? {}) as BleErrorLike;
  const message = e.reason ?? e.message ?? 'Bluetooth error';
  switch (e.errorCode) {
    case 3:
      return new TransportError('TIMEOUT', message);
    case 100:
    case 102:
    case 601: // location services off (needed to scan on Android 11 and older)
      return new TransportError('UNAVAILABLE', message);
    case 101:
      return new TransportError('PERMISSION_DENIED', message);
    case 200:
    case 201:
      return new TransportError('CONNECTION_REFUSED', message);
    case 204:
      return new TransportError('NOT_FOUND', message);
    default:
      return new TransportError('UNKNOWN', message);
  }
}
