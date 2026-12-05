// A fake BLE library whose one device is the simulated ELM327.
import { SimulatedElm327Transport } from '@/dev/SimulatedElm327Transport';
import { base64ToText, textToBase64 } from '@/core/obd/transports/encoding';
import type { BleCharacteristicLike, BleDeviceLike, BleErrorLike, BleManagerLike } from '@/core/obd/transports/nativeTypes';

export const characteristic = (uuid: string, over: Partial<BleCharacteristicLike> = {}): BleCharacteristicLike => ({
  uuid,
  isNotifiable: false,
  isIndicatable: false,
  isWritableWithResponse: false,
  isWritableWithoutResponse: false,
  ...over,
});

export const uuid16 = (short: string) => `0000${short}-0000-1000-8000-00805f9b34fb`;

export class FakeBle implements BleManagerLike {
  readonly sim = new SimulatedElm327Transport({ chunkSize: 20 });
  adapterState = 'PoweredOn';
  connectError: BleErrorLike | null = null;
  hasSerial = true;
  readonly calls: string[] = [];
  readonly writes: string[] = [];
  removed = 0;
  scanListener: ((e: BleErrorLike | null, d: BleDeviceLike | null) => void) | null = null;
  private dropListener: ((e: BleErrorLike | null) => void) | null = null;

  async state() {
    return this.adapterState;
  }
  startDeviceScan(_u: string[] | null, _o: unknown, listener: FakeBle['scanListener']) {
    this.scanListener = listener;
  }
  stopDeviceScan() {
    this.calls.push('stopScan');
  }
  async connectToDevice(id: string) {
    if (this.connectError) throw this.connectError;
    this.calls.push('connect');
    await this.sim.connect({ id, name: 'Fake', kind: 'ble' });
  }
  async cancelDeviceConnection() {
    this.calls.push('cancel');
    await this.sim.disconnect();
  }
  async discoverAllServicesAndCharacteristicsForDevice() {}
  async servicesForDevice() {
    return [{ uuid: uuid16('1800') }, ...(this.hasSerial ? [{ uuid: uuid16('fff0') }] : [])];
  }
  async characteristicsForDevice(_id: string, service: string) {
    return service === uuid16('fff0')
      ? [
          characteristic(uuid16('fff1'), { isNotifiable: true }),
          characteristic(uuid16('fff2'), { isWritableWithoutResponse: true }),
        ]
      : [characteristic(uuid16('2a00'))];
  }
  monitorCharacteristicForDevice(
    _id: string,
    _s: string,
    _c: string,
    listener: (e: BleErrorLike | null, c: { value: string | null } | null) => void,
  ) {
    const off = this.sim.onData((chunk) => listener(null, { value: textToBase64(chunk) }));
    return {
      remove: () => {
        this.removed += 1;
        off();
      },
    };
  }
  async writeCharacteristicWithResponseForDevice(_i: string, _s: string, _c: string, value: string) {
    await this.writeCharacteristicWithoutResponseForDevice(_i, _s, _c, value);
  }
  async writeCharacteristicWithoutResponseForDevice(_i: string, _s: string, _c: string, value: string) {
    const text = base64ToText(value);
    this.writes.push(text);
    await this.sim.write(text);
  }
  onDeviceDisconnected(_id: string, listener: (e: BleErrorLike | null) => void) {
    this.dropListener = listener;
    return { remove: () => void (this.dropListener = null) };
  }
  drop() {
    void this.sim.disconnect();
    this.dropListener?.({ reason: 'link lost' });
  }
}
