// The small part of react-native-ble-plx that Motryx uses. Code and tests depend on these types,
// not on the library, so the library can be swapped in one place (native.ts).

export type BleSubscription = { remove: () => void };

export type BleDeviceLike = { id: string; name: string | null; localName?: string | null; rssi?: number | null };

export type BleCharacteristicLike = {
  uuid: string;
  isNotifiable: boolean;
  isIndicatable: boolean;
  isWritableWithResponse: boolean;
  isWritableWithoutResponse: boolean;
};

export type BleServiceLike = { uuid: string };

export type BleErrorLike = { errorCode?: number; message?: string; reason?: string | null };

export interface BleManagerLike {
  state(): Promise<string>;
  startDeviceScan(
    uuids: string[] | null,
    options: { allowDuplicates?: boolean } | null,
    listener: (error: BleErrorLike | null, device: BleDeviceLike | null) => void,
  ): unknown;
  stopDeviceScan(): unknown;
  connectToDevice(id: string, options?: { timeout?: number }): Promise<unknown>;
  cancelDeviceConnection(id: string): Promise<unknown>;
  discoverAllServicesAndCharacteristicsForDevice(id: string): Promise<unknown>;
  servicesForDevice(id: string): Promise<BleServiceLike[]>;
  characteristicsForDevice(id: string, serviceUuid: string): Promise<BleCharacteristicLike[]>;
  monitorCharacteristicForDevice(
    id: string,
    serviceUuid: string,
    characteristicUuid: string,
    listener: (error: BleErrorLike | null, characteristic: { value: string | null } | null) => void,
  ): BleSubscription;
  writeCharacteristicWithResponseForDevice(
    id: string,
    serviceUuid: string,
    characteristicUuid: string,
    base64: string,
  ): Promise<unknown>;
  writeCharacteristicWithoutResponseForDevice(
    id: string,
    serviceUuid: string,
    characteristicUuid: string,
    base64: string,
  ): Promise<unknown>;
  onDeviceDisconnected(id: string, listener: (error: BleErrorLike | null) => void): BleSubscription;
}

// ---- Classic Bluetooth (Android) ----
// The small part of react-native-bluetooth-classic that Motryx uses. Also kept behind an interface
// so tests can use a fake and the library can be swapped in native.ts.

export type ClassicDeviceLike = { address: string; name: string | null; bonded?: boolean | null };

export type ClassicSubscription = { remove: () => void };

export interface ClassicManagerLike {
  isBluetoothEnabled(): Promise<boolean>;
  getBondedDevices(): Promise<ClassicDeviceLike[]>;
  connectToDevice(address: string, options?: Record<string, unknown>): Promise<unknown>;
  disconnectFromDevice(address: string): Promise<boolean>;
  writeToDevice(address: string, message: string): Promise<boolean>;
  onDeviceRead(address: string, listener: (event: { data: string }) => void): ClassicSubscription;
  onDeviceDisconnected(listener: (event: { device: { address: string } }) => void): ClassicSubscription;
}
