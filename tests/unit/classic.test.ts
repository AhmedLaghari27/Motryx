import { ConnectionManager } from '@/core/obd/adapter/ConnectionManager';
import { CLASSIC_ATTEMPTS, mapClassicError } from '@/core/obd/transports/classicPlan';
import { listPairedDevices } from '@/core/obd/transports/classicScanner';
import { ClassicTransport } from '@/core/obd/transports/ClassicTransport';
import { RoutingTransport } from '@/core/obd/transports/RoutingTransport';
import { TransportError, type Transport } from '@/core/obd/transports/Transport';
import { waitForState } from '../helpers/connection';
import { FakeClassic } from '../helpers/fakeClassic';

const TARGET = { id: '00:1D:A5:00:00:01', name: 'OBDII', kind: 'classic' } as const;
const make = (fake = new FakeClassic(), connectTimeoutMs = 200) => ({
  fake,
  transport: new ClassicTransport(fake, { settleMs: 0, connectTimeoutMs }),
});

describe('classic settings', () => {
  it('asks for raw data with no delimiter, insecure socket first', () => {
    expect(CLASSIC_ATTEMPTS[0]).toMatchObject({ delimiter: '', secure: false, connectorType: 'rfcomm' });
    expect(CLASSIC_ATTEMPTS[1]).toMatchObject({ delimiter: '', secure: true });
  });
  it('maps library errors', () => {
    expect(mapClassicError({ code: 'BLUETOOTH_NOT_ENABLED', message: 'off' }).code).toBe('UNAVAILABLE');
    expect(mapClassicError({ code: 'CONNECTION_FAILED', message: 'x' }).code).toBe('CONNECTION_REFUSED');
    expect(mapClassicError({ message: 'Need android.permission.BLUETOOTH_CONNECT permission' }).code).toBe('PERMISSION_DENIED');
    expect(mapClassicError(new Error('odd')).code).toBe('UNKNOWN');
    expect(mapClassicError(new TransportError('TIMEOUT', 't')).code).toBe('TIMEOUT');
  });
});

describe('paired adapters', () => {
  it('lists paired devices with likely adapters first and unnamed ones by address', async () => {
    const fake = new FakeClassic();
    fake.bonded = [
      { address: 'AA', name: 'Headphones' },
      { address: 'BB', name: null },
      { address: 'CC', name: 'OBDII' },
    ];
    const list = await listPairedDevices(fake);
    expect(list.map((d) => d.id)).toEqual(['CC', 'AA', 'BB']);
    expect(list[0]?.likelyAdapter).toBe(true);
    expect(list[2]?.name).toBe('BB');
  });
  it('says so when Bluetooth is off', async () => {
    const fake = new FakeClassic();
    fake.enabled = false;
    await expect(listPairedDevices(fake)).rejects.toMatchObject({ code: 'UNAVAILABLE' });
  });
});

describe('ClassicTransport', () => {
  it('connects through the real protocol setup and reports the protocol', async () => {
    const { fake, transport } = make();
    const manager = new ConnectionManager(transport);
    await manager.connect(TARGET);
    expect(manager.getSnapshot().state).toBe('connected');
    expect(manager.getSnapshot().info?.protocolNumber).toBe('6');
    expect(fake.attempts).toHaveLength(1);
    expect(fake.attempts[0]).toMatchObject({ secure: false, delimiter: '' });
    await manager.disconnect();
  });

  it('retries with a secure socket when the insecure one is refused', async () => {
    const { fake, transport } = make();
    fake.failures = [{ code: 'CONNECTION_FAILED', message: 'read failed' }];
    await transport.connect(TARGET);
    expect(fake.attempts.map((a) => a.secure)).toEqual([false, true]);
    expect(fake.sim.isConnected).toBe(true);
    await transport.disconnect();
  });

  it('reports the last error when both attempts fail', async () => {
    const { fake, transport } = make();
    fake.failures = [{ code: 'CONNECTION_FAILED', message: 'a' }, { code: 'CONNECTION_FAILED', message: 'b' }];
    await expect(transport.connect(TARGET)).rejects.toMatchObject({ code: 'CONNECTION_REFUSED', message: 'b' });
    expect(fake.attempts).toHaveLength(2);
  });

  it('does not retry when Bluetooth permission is missing or Bluetooth is off', async () => {
    const denied = make();
    denied.fake.failures = [{ message: 'SecurityException: BLUETOOTH_CONNECT' }];
    await expect(denied.transport.connect(TARGET)).rejects.toMatchObject({ code: 'PERMISSION_DENIED' });
    expect(denied.fake.attempts).toHaveLength(1);

    const off = make();
    off.fake.enabled = false;
    await expect(off.transport.connect(TARGET)).rejects.toMatchObject({ code: 'UNAVAILABLE' });
    expect(off.fake.attempts).toHaveLength(0);
  });

  it('gives up with a timeout when the adapter never answers, and closes what it started', async () => {
    const { fake, transport } = make(new FakeClassic(), 30);
    fake.hang = true;
    await expect(transport.connect(TARGET)).rejects.toMatchObject({ code: 'TIMEOUT' });
    expect(fake.calls).toContain('disconnect');
  });

  it('can be cancelled while still connecting', async () => {
    const { fake, transport } = make(new FakeClassic(), 500);
    fake.hang = true;
    const attempt = transport.connect(TARGET);
    await transport.disconnect();
    await expect(attempt).rejects.toBeDefined();
    expect(fake.sim.isConnected).toBe(false);
  });

  it('writes commands as given and rejects clearly when the write fails', async () => {
    const { fake, transport } = make();
    await transport.connect(TARGET);
    await transport.write('010C\r');
    expect(fake.writes).toEqual(['010C\r']);
    fake.writeResult = false;
    await expect(transport.write('010D\r')).rejects.toMatchObject({ code: 'UNAVAILABLE' });
    await transport.disconnect();
    await expect(transport.write('010C\r')).rejects.toMatchObject({ code: 'UNAVAILABLE' });
  });

  it('strips NUL padding from received data', async () => {
    const { fake, transport } = make();
    const chunks: string[] = [];
    transport.onData((c) => chunks.push(c));
    await transport.connect(TARGET);
    fake.emitRaw('\0\0OK\r\r>\0');
    fake.emitRaw('\0');
    expect(chunks).toEqual(['OK\r\r>']);
    await transport.disconnect();
  });

  it('reports an unexpected drop once, and never our own disconnect', async () => {
    const { fake, transport } = make();
    const drops = jest.fn();
    transport.onDisconnect(drops);
    await transport.connect(TARGET);
    await transport.disconnect();
    expect(drops).not.toHaveBeenCalled();

    await transport.connect(TARGET);
    fake.drop();
    fake.drop();
    expect(drops).toHaveBeenCalledTimes(1);
  });

  it('reconnects after a drop', async () => {
    const { fake, transport } = make();
    const manager = new ConnectionManager(transport, { backoffMs: [5] });
    await manager.connect(TARGET);
    fake.drop();
    expect(manager.getSnapshot().state).toBe('reconnecting');
    await waitForState(manager, 'connected');
    await manager.disconnect();
  });
});

describe('RoutingTransport', () => {
  const stub = (kind: 'ble' | 'classic') => {
    let data: ((c: string) => void) | null = null;
    let drop: ((r?: string) => void) | null = null;
    const t: Transport & { connected: number; disconnected: number; emit: (c: string) => void; fall: () => void } = {
      kind,
      connected: 0,
      disconnected: 0,
      connect: async () => void (t.connected += 1),
      disconnect: async () => void (t.disconnected += 1),
      write: async () => undefined,
      onData: (l) => {
        data = l;
        return () => undefined;
      },
      onDisconnect: (l) => {
        drop = l;
        return () => undefined;
      },
      emit: (c) => data?.(c),
      fall: () => drop?.('gone'),
    };
    return t;
  };

  it('sends each connection to the link of its kind and drops the other one', async () => {
    const ble = stub('ble');
    const classic = stub('classic');
    const router = new RoutingTransport({ ble, classic });
    await router.connect({ id: '1', name: null, kind: 'ble' });
    expect([ble.connected, classic.connected, router.kind]).toEqual([1, 0, 'ble']);
    await router.connect({ id: '2', name: null, kind: 'classic' });
    expect([ble.disconnected, classic.connected, router.kind]).toEqual([1, 1, 'classic']);
  });

  it('passes on data and drops only from the active link', async () => {
    const ble = stub('ble');
    const classic = stub('classic');
    const router = new RoutingTransport({ ble, classic });
    const got: string[] = [];
    const drops: (string | undefined)[] = [];
    router.onData((c) => got.push(c));
    router.onDisconnect((r) => drops.push(r));
    await router.connect({ id: '2', name: null, kind: 'classic' });
    ble.emit('stray');
    ble.fall();
    classic.emit('OK>');
    classic.fall();
    expect(got).toEqual(['OK>']);
    expect(drops).toEqual(['gone']);
  });

  it('refuses a kind this build cannot use, and writes before connecting', async () => {
    const router = new RoutingTransport({ ble: stub('ble') });
    await expect(router.connect({ id: '2', name: null, kind: 'classic' })).rejects.toMatchObject({ code: 'UNAVAILABLE' });
    await expect(router.write('x')).rejects.toMatchObject({ code: 'UNAVAILABLE' });
  });
});
