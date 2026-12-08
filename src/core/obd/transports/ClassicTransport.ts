import { CLASSIC_ATTEMPTS, mapClassicError } from './classicPlan';
import type { ClassicManagerLike, ClassicSubscription } from './nativeTypes';
import { TransportError, type AdapterTarget, type Transport, type Unsubscribe } from './Transport';

export type ClassicOptions = {
  /** Per attempt. The library has no timeout of its own. */
  connectTimeoutMs?: number;
  /** Time for the adapter to settle before the first command is sent. */
  settleMs?: number;
};

type Link = { address: string; subscriptions: ClassicSubscription[] };

const delay = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
const ignore = () => undefined;

/** An ELM327 reached over classic Bluetooth (Android). The adapter must be paired in system settings first. */
export class ClassicTransport implements Transport {
  readonly kind = 'classic' as const;
  private readonly manager: ClassicManagerLike;
  private readonly options: ClassicOptions;
  private link: Link | null = null;
  private readonly dataListeners = new Set<(chunk: string) => void>();
  private readonly dropListeners = new Set<(reason?: string) => void>();

  constructor(manager: ClassicManagerLike, options: ClassicOptions = {}) {
    this.manager = manager;
    this.options = options;
  }

  async connect(target: AdapterTarget): Promise<void> {
    if (this.link) await this.disconnect();
    const link: Link = { address: target.id, subscriptions: [] };
    this.link = link;
    const stillMine = () => {
      if (this.link !== link) throw new TransportError('UNKNOWN', 'Connection was cancelled');
    };

    try {
      if (!(await this.manager.isBluetoothEnabled())) throw new TransportError('UNAVAILABLE', 'Bluetooth is turned off');
      stillMine();

      let lastError: unknown = null;
      let connected = false;
      for (const attempt of CLASSIC_ATTEMPTS) {
        try {
          await this.attempt(link, attempt);
          connected = true;
          break;
        } catch (error) {
          stillMine();
          lastError = error;
          // A wrong guess about the socket type is retried; a missing permission or Bluetooth off is not.
          const mapped = mapClassicError(error);
          if (mapped.code === 'PERMISSION_DENIED' || mapped.code === 'UNAVAILABLE') throw mapped;
          await this.manager.disconnectFromDevice(link.address).catch(ignore);
        }
      }
      if (!connected) throw lastError ?? new TransportError('CONNECTION_REFUSED', 'Could not connect');
      stillMine();

      link.subscriptions.push(
        this.manager.onDeviceRead(link.address, (event) => {
          if (this.link !== link) return;
          const text = event.data.replace(/\0/g, '');
          if (text) this.dataListeners.forEach((listener) => listener(text));
        }),
        this.manager.onDeviceDisconnected((event) => {
          if (event.device.address === link.address) this.drop(link, 'Bluetooth link lost');
        }),
      );
      await delay(this.options.settleMs ?? 300);
      stillMine();
    } catch (error) {
      if (this.link === link) await this.disconnect();
      else if (this.link?.address !== link.address) await this.manager.disconnectFromDevice(link.address).catch(ignore);
      throw mapClassicError(error);
    }
  }

  /** One connection attempt with a time limit. Whatever it finishes with after that is closed again. */
  private async attempt(link: Link, settings: Record<string, unknown>): Promise<void> {
    let timedOut = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const connecting = this.manager.connectToDevice(link.address, settings);
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        timedOut = true;
        reject(new TransportError('TIMEOUT', 'The adapter did not answer in time'));
      }, this.options.connectTimeoutMs ?? 15000);
    });
    connecting.then(
      () => {
        if (timedOut || this.link !== link) void this.manager.disconnectFromDevice(link.address).catch(ignore);
      },
      ignore,
    );
    try {
      await Promise.race([connecting, timeout]);
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  async disconnect(): Promise<void> {
    const link = this.link;
    if (!link) return;
    this.link = null; // from here on, callbacks from this link are ignored
    link.subscriptions.forEach((s) => s.remove());
    await this.manager.disconnectFromDevice(link.address).catch(ignore);
  }

  async write(data: string): Promise<void> {
    const link = this.link;
    if (!link) throw new TransportError('UNAVAILABLE', 'Not connected');
    try {
      const ok = await this.manager.writeToDevice(link.address, data);
      if (ok === false) throw new TransportError('UNAVAILABLE', 'The adapter did not accept the command');
    } catch (error) {
      throw mapClassicError(error);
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
    link.subscriptions.forEach((s) => s.remove());
    void this.manager.disconnectFromDevice(link.address).catch(ignore);
    this.dropListeners.forEach((listener) => listener(reason));
  }
}
