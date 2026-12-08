import { TransportError, type AdapterKind, type AdapterTarget, type Transport, type Unsubscribe } from './Transport';

/**
 * One transport for the ELM327 layer that hands each connection to the right link (BLE or classic
 * Bluetooth) by the target's kind. Data and drops are passed on only from the link in use.
 */
export class RoutingTransport implements Transport {
  private readonly links: Partial<Record<AdapterKind, Transport>>;
  private active: Transport | null = null;
  private readonly dataListeners = new Set<(chunk: string) => void>();
  private readonly dropListeners = new Set<(reason?: string) => void>();

  constructor(links: Partial<Record<AdapterKind, Transport>>) {
    this.links = links;
    for (const link of Object.values(links)) {
      if (!link) continue;
      link.onData((chunk) => {
        if (this.active === link) this.dataListeners.forEach((l) => l(chunk));
      });
      link.onDisconnect((reason) => {
        if (this.active === link) this.dropListeners.forEach((l) => l(reason));
      });
    }
  }

  get kind(): AdapterKind {
    return this.active?.kind ?? 'ble';
  }

  async connect(target: AdapterTarget): Promise<void> {
    const next = this.links[target.kind];
    if (!next) throw new TransportError('UNAVAILABLE', `This build cannot use ${target.kind} adapters`);
    if (this.active && this.active !== next) await this.active.disconnect();
    this.active = next;
    await next.connect(target);
  }

  async disconnect(): Promise<void> {
    await this.active?.disconnect();
  }

  async write(data: string): Promise<void> {
    if (!this.active) throw new TransportError('UNAVAILABLE', 'Not connected');
    await this.active.write(data);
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
}
