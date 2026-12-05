import { ConnectionManager } from '@/core/obd/adapter/ConnectionManager';
import { mapBleError, pickSerialChannel, shortUuid } from '@/core/obd/transports/blePlan';
import { startBleScan, type FoundDevice } from '@/core/obd/transports/bleScanner';
import { BleTransport } from '@/core/obd/transports/BleTransport';
import { base64ToText, chunkText, textToBase64 } from '@/core/obd/transports/encoding';
import { waitForState } from '../helpers/connection';
import { characteristic, FakeBle, uuid16 } from '../helpers/fakeBle';

const TARGET = { id: 'aa', name: 'OBDII', kind: 'ble' } as const;
const make = (ble = new FakeBle()) => ({ ble, transport: new BleTransport(ble, { settleMs: 0 }) });

describe('encoding', () => {
  it('matches standard base64 for every padding length', () => {
    const vectors = [['', ''], ['A', 'QQ=='], ['AT', 'QVQ='], ['ATZ', 'QVRa'], ['010C\r', 'MDEwQw0='], ['OK\r>', 'T0sNPg==']] as const;
    for (const [text, encoded] of vectors) {
      expect(textToBase64(text)).toBe(encoded);
      expect(base64ToText(encoded)).toBe(text);
    }
  });
  it('drops NUL padding and chunks text', () => {
    expect(base64ToText(textToBase64('OK\0\0>'))).toBe('OK>');
    expect(chunkText('abcdefg', 3)).toEqual(['abc', 'def', 'g']);
  });
});

describe('serial channel choice', () => {
  const rw = characteristic(uuid16('ffe1'), { isNotifiable: true, isWritableWithoutResponse: true });

  it('shortens standard UUIDs only', () => {
    expect(shortUuid(uuid16('FFF0'))).toBe('fff0');
    expect(shortUuid('6E400001-B5A3-F393-E0A9-E50E24DCCA9E')).toBe('6e400001-b5a3-f393-e0a9-e50e24dcca9e');
  });
  it('accepts one characteristic for both directions', () => {
    expect(pickSerialChannel([{ uuid: uuid16('ffe0'), characteristics: [rw] }])).toMatchObject({
      notifyUuid: rw.uuid,
      writeUuid: rw.uuid,
      withResponse: false,
    });
  });
  it('prefers a known service over an unknown one', () => {
    const channel = pickSerialChannel([
      { uuid: uuid16('abcd'), characteristics: [rw] },
      { uuid: uuid16('ffe0'), characteristics: [rw] },
    ]);
    expect(channel?.serviceUuid).toBe(uuid16('ffe0'));
  });
  it('ignores standard services and one-way services', () => {
    expect(pickSerialChannel([{ uuid: uuid16('180f'), characteristics: [rw] }])).toBeNull();
    const notifyOnly = characteristic(uuid16('fff1'), { isNotifiable: true });
    expect(pickSerialChannel([{ uuid: uuid16('fff0'), characteristics: [notifyOnly] }])).toBeNull();
  });
  it('maps library error codes', () => {
    expect(mapBleError({ errorCode: 101 }).code).toBe('PERMISSION_DENIED');
    expect(mapBleError({ errorCode: 102 }).code).toBe('UNAVAILABLE');
    expect(mapBleError({ errorCode: 3 }).code).toBe('TIMEOUT');
    expect(mapBleError(new Error('x')).code).toBe('UNKNOWN');
  });
});

describe('BleTransport', () => {
  it('connects through the real protocol setup and reports the protocol', async () => {
    const { transport } = make();
    const manager = new ConnectionManager(transport);
    await manager.connect(TARGET);
    expect(manager.getSnapshot().state).toBe('connected');
    expect(manager.getSnapshot().info?.protocolNumber).toBe('6');
    await manager.disconnect();
  });

  it('writes in packets of at most 20 characters', async () => {
    const { ble, transport } = make();
    await transport.connect(TARGET);
    await transport.write(`${'1'.repeat(45)}\r`);
    expect(ble.writes.map((w) => w.length)).toEqual([20, 20, 6]);
    await transport.disconnect();
  });

  it('rejects clearly when Bluetooth is off, the device refuses, or it is not an adapter', async () => {
    const off = make();
    off.ble.adapterState = 'PoweredOff';
    await expect(off.transport.connect(TARGET)).rejects.toMatchObject({ code: 'UNAVAILABLE' });

    const refused = make();
    refused.ble.connectError = { errorCode: 200 };
    await expect(refused.transport.connect(TARGET)).rejects.toMatchObject({ code: 'CONNECTION_REFUSED' });

    const other = make();
    other.ble.hasSerial = false;
    await expect(other.transport.connect(TARGET)).rejects.toMatchObject({ code: 'UNKNOWN' });
    expect(other.ble.calls).toContain('cancel');
  });

  it('reports an unexpected drop once, and never our own disconnect', async () => {
    const { ble, transport } = make();
    const drops = jest.fn();
    transport.onDisconnect(drops);
    await transport.connect(TARGET);
    await transport.disconnect();
    expect(drops).not.toHaveBeenCalled();

    await transport.connect(TARGET);
    ble.drop();
    ble.drop();
    expect(drops).toHaveBeenCalledTimes(1);
    await expect(transport.write('010C\r')).rejects.toMatchObject({ code: 'UNAVAILABLE' });
  });

  it('waits while Bluetooth is still starting up', async () => {
    const { ble, transport } = make();
    ble.adapterState = 'Unknown';
    setTimeout(() => (ble.adapterState = 'PoweredOn'), 50);
    await transport.connect(TARGET);
    expect(ble.sim.isConnected).toBe(true);
    await transport.disconnect();
  });

  it('can be cancelled while still connecting', async () => {
    const { ble, transport } = make();
    const attempt = transport.connect(TARGET);
    await transport.disconnect();
    await expect(attempt).rejects.toBeDefined();
    expect(ble.sim.isConnected).toBe(false);
  });

  it('reconnects after a drop', async () => {
    const { ble, transport } = make();
    const manager = new ConnectionManager(transport, { backoffMs: [5] });
    await manager.connect(TARGET);
    ble.drop();
    expect(manager.getSnapshot().state).toBe('reconnecting');
    await waitForState(manager, 'connected');
    await manager.disconnect();
  });
});

describe('BLE scan', () => {
  it('lists named devices, likely adapters first, and stops once', async () => {
    const ble = new FakeBle();
    let latest: FoundDevice[] = [];
    const stop = await startBleScan(ble, (d) => (latest = d), () => undefined);
    ble.scanListener?.(null, { id: '1', name: 'Headphones', rssi: -30 });
    ble.scanListener?.(null, { id: '2', name: null, rssi: -20 });
    ble.scanListener?.(null, { id: '3', name: 'IOS-Vlink', rssi: -70 });
    expect(latest.map((d) => d.id)).toEqual(['3', '1']);
    stop();
    stop();
    expect(ble.calls).toEqual(['stopScan']);
  });
});
