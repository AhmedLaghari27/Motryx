import { mapBleError, pickSerialChannel, waitForBleReady, type SerialChannel } from './blePlan';
import { base64ToText, chunkText, textToBase64 } from './encoding';
import type { BleManagerLike, BleSubscription } from './nativeTypes';
import { TransportError, type AdapterTarget, type Transport, type Unsubscribe } from './Transport';

export type BleOptions = {
  connectTimeoutMs?: number;
  /** Time for notifications to switch on before the first command is sent. */
  settleMs?: number;
};

/** The largest write every BLE link accepts without negotiating a bigger packet size. */
const CHUNK_SIZE = 20;

type Link = { id: string; channel: SerialChannel | null; subscriptions: BleSubscription[] };

const delay = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
const ignore = () => undefined;

export class BleTransport implements Transport {
  readonly kind = 'ble' as const;
  private readonly manager: BleManagerLike;
  private readonly options: BleOptions;
  private link: Link | null = null;
  private readonly dataListeners = new Set<(chunk: string) => void>();
  private readonly dropListeners = new Set<(reason?: string) => void>();

  constructor(manager: BleManagerLike, options: BleOptions = {}) {
    this.manager = manager;
    this.options = options;
  }

  async connect(target: AdapterTarget): Promise<void> {
    // No await unless there is an old link: disconnect() must be able to cancel us immediately.
    if (this.link) await this.disconnect();
    const link: Link = { id: target.id, channel: null, subscriptions: [] };
    this.link = link;
    // Every await below may be overtaken by disconnect() or a drop.
    const stillMine = () => {
      if (this.link !== link) throw new TransportError('UNKNOWN', 'Connection was cancelled');
    };

    try {
      await waitForBleReady(this.manager);
      stillMine();
      await this.manager.connectToDevice(link.id, { timeout: this.options.connectTimeoutMs ?? 10000 });
      stillMine();
      link.subscriptions.push(
        this.manager.onDeviceDisconnected(link.id, (error) => this.drop(link, error?.reason ?? undefined)),
      );
      await this.manager.discoverAllServicesAndCharacteristicsForDevice(link.id);
      stillMine();

      const services = await this.manager.servicesForDevice(link.id);
      const described = await Promise.all(
        services.map(async (s) => ({
          uuid: s.uuid,
          characteristics: await this.manager.characteristicsForDevice(link.id, s.uuid),
        })),
      );
      stillMine();
      const channel = pickSerialChannel(described);
      if (!channel) throw new TransportError('UNKNOWN', 'This device has no serial channel, so it is not a BLE OBD adapter');
      link.channel = channel;

      link.subscriptions.push(
        this.manager.monitorCharacteristicForDevice(link.id, channel.serviceUuid, channel.notifyUuid, (error, c) => {
          if (this.link !== link) return;
          if (error) this.drop(link, error.reason ?? error.message);
          else if (c?.value) {
            const text = base64ToText(c.value);
            this.dataListeners.forEach((listener) => listener(text));
          }
        }),
      );
      await delay(this.options.settleMs ?? 300);
      stillMine();
    } catch (error) {
      if (this.link === link) await this.disconnect();
      // Cancelled while the phone was still connecting: do not leave the adapter held.
      else if (this.link?.id !== link.id) await this.manager.cancelDeviceConnection(link.id).catch(ignore);
      throw mapBleError(error);
    }
  }

  async disconnect(): Promise<void> {
    const link = this.link;
    if (!link) return;
    this.link = null; // from here on, callbacks from this link are ignored
    // Close the connection before removing the monitor: older versions of the library could
    // crash Android when a monitor was cancelled on a live link.
    await this.manager.cancelDeviceConnection(link.id).catch(ignore);
    link.subscriptions.forEach((s) => s.remove());
  }

  async write(data: string): Promise<void> {
    const link = this.link;
    const channel = link?.channel;
    if (!link || !channel) throw new TransportError('UNAVAILABLE', 'Not connected');
    try {
      for (const chunk of chunkText(data, CHUNK_SIZE)) {
        const args = [link.id, channel.serviceUuid, channel.writeUuid, textToBase64(chunk)] as const;
        if (channel.withResponse) await this.manager.writeCharacteristicWithResponseForDevice(...args);
        else await this.manager.writeCharacteristicWithoutResponseForDevice(...args);
      }
    } catch (error) {
      throw mapBleError(error);
    }
  }

  onData(listener: (chunk: string) => void): Unsubscribe {
    this.dataListeners.add(listener);
    return () => {
      this.dataListeners.delete(listener);
    };
  }

  onDisconnect(listener: (reason?: string) => void): Unsubscribe {
    this.dropListeners.add(listener);
    return () => {
      this.dropListeners.delete(listener);
    };
  }

  /** An unexpected end of this link. Reported once. */
  private drop(link: Link, reason?: string): void {
    if (this.link !== link) return;
    this.link = null;
    void this.manager.cancelDeviceConnection(link.id).catch(ignore);
    link.subscriptions.forEach((s) => s.remove());
    this.dropListeners.forEach((listener) => listener(reason));
  }
}
