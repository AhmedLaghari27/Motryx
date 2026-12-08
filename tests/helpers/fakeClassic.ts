// A fake classic Bluetooth library whose one paired device is the simulated ELM327.
import { SimulatedElm327Transport } from '@/dev/SimulatedElm327Transport';
import type { ClassicDeviceLike, ClassicManagerLike } from '@/core/obd/transports/nativeTypes';

export class FakeClassic implements ClassicManagerLike {
  readonly sim = new SimulatedElm327Transport({ chunkSize: 6 });
  enabled = true;
  bonded: ClassicDeviceLike[] = [{ address: '00:1D:A5:00:00:01', name: 'OBDII', bonded: true }];
  /** Rejections for the next attempts, one per attempt; an empty slot means success. */
  failures: (unknown | null)[] = [];
  /** Never answers the connect call, to test the time limit. */
  hang = false;
  readonly attempts: Record<string, unknown>[] = [];
  readonly calls: string[] = [];
  readonly writes: string[] = [];
  writeResult = true;
  private dropListener: ((e: { device: { address: string } }) => void) | null = null;
  private address = '';
  private readListeners = new Set<(e: { data: string }) => void>();

  async isBluetoothEnabled() {
    return this.enabled;
  }
  async getBondedDevices() {
    return this.bonded;
  }
  async connectToDevice(address: string, options: Record<string, unknown> = {}) {
    this.attempts.push(options);
    this.address = address;
    if (this.hang) return new Promise<never>(() => undefined);
    const failure = this.failures.shift();
    if (failure) throw failure;
    this.calls.push('connect');
    await this.sim.connect({ id: address, name: 'OBDII', kind: 'classic' });
    return {};
  }
  async disconnectFromDevice() {
    this.calls.push('disconnect');
    await this.sim.disconnect();
    return true;
  }
  async writeToDevice(_address: string, message: string) {
    this.writes.push(message);
    if (!this.writeResult) return false;
    await this.sim.write(message);
    return true;
  }
  onDeviceRead(_address: string, listener: (e: { data: string }) => void) {
    this.readListeners.add(listener);
    const off = this.sim.onData((chunk) => listener({ data: chunk }));
    return {
      remove: () => {
        this.readListeners.delete(listener);
        off();
      },
    };
  }
  onDeviceDisconnected(listener: (e: { device: { address: string } }) => void) {
    this.dropListener = listener;
    return { remove: () => void (this.dropListener = null) };
  }
  /** Data as the library would deliver it, without going through the simulator. */
  emitRaw(data: string) {
    this.readListeners.forEach((l) => l({ data }));
  }
  drop() {
    void this.sim.disconnect();
    this.dropListener?.({ device: { address: this.address } });
  }
}
