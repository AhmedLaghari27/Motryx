import { ConnectionManager } from '@/core/obd/adapter/ConnectionManager';
import { describeDtc } from '@/core/obd/diagnostics/descriptions';
import { decodeDtc, parseDtcs } from '@/core/obd/diagnostics/dtc';
import { busFor, parseFrames } from '@/core/obd/diagnostics/frames';
import { parseReadiness } from '@/core/obd/diagnostics/readiness';
import { clearDiagnostics, readDiagnostics } from '@/core/obd/diagnostics/session';
import { SimulatedElm327Transport, type SimScenario } from '@/dev/SimulatedElm327Transport';

const messages = (lines: string[], bus: 'can11' | 'can29' | 'legacy' = 'can11') => {
  const result = parseFrames(lines, bus);
  if (!result.ok) throw new Error('bad frames');
  return result.messages;
};

describe('frames', () => {
  it('maps protocol numbers to a bus', () => {
    expect([busFor('3'), busFor('6'), busFor('7'), busFor('A'), busFor(null)]).toEqual(['legacy', 'can11', 'can29', null, null]);
  });

  it('keeps control units apart and ignores padding', () => {
    expect(messages(['7E8044301013300000000', '7E9024300AAAAAAAAAA'])).toEqual([
      { ecu: '7E8', data: [0x43, 0x01, 0x01, 0x33] },
      { ecu: '7E9', data: [0x43, 0x00] },
    ]);
  });

  it('rebuilds a long reply even when another unit answers in between', () => {
    const [first, second] = messages(['7E8100A430403010171', '7E9024300', '7E82104200442AAAAAA']);
    expect(first).toEqual({ ecu: '7E9', data: [0x43, 0x00] });
    expect(parseDtcs([second!], 0x03, 'can11')?.map((d) => d.code)).toEqual(['P0301', 'P0171', 'P0420', 'P0442']);
  });

  it('rejects missing, out-of-order and unreadable frames', () => {
    expect(parseFrames(['7E8100A430403010171'], 'can11').ok).toBe(false);
    expect(parseFrames(['7E8100A430403010171', '7E82204200442'], 'can11').ok).toBe(false);
    expect(parseFrames(['7E82104200442'], 'can11').ok).toBe(false);
    expect(parseFrames(['<DATA ERROR'], 'can11').ok).toBe(false);
  });

  it('reads 29-bit and older protocol headers', () => {
    expect(messages(['18DAF11004430101330000'], 'can29')[0]?.ecu).toBe('18DAF110');
    expect(messages(['486B104301330000000032'], 'legacy')[0]).toEqual({ ecu: '10', data: [0x43, 1, 0x33, 0, 0, 0, 0] });
  });
});

describe('fault codes', () => {
  it('decodes all four systems', () => {
    expect([decodeDtc(0x01, 0x33), decodeDtc(0x43, 0x00), decodeDtc(0x92, 0x34), decodeDtc(0xc1, 0x00)]).toEqual(
      ['P0133', 'C0300', 'B1234', 'U0100'],
    );
  });

  it('does not mistake the CAN count byte for part of a code', () => {
    expect(parseDtcs(messages(['7E804430101330000']), 0x03, 'can11')).toEqual([{ code: 'P0133', ecu: '7E8' }]);
  });

  it('skips padding on older protocols', () => {
    expect(parseDtcs(messages(['486B104301330000000032'], 'legacy'), 0x03, 'legacy')).toEqual([{ code: 'P0133', ecu: '10' }]);
  });

  it('rejects a reply shorter than its count, or for another request', () => {
    expect(parseDtcs([{ ecu: '7E8', data: [0x43, 2, 1, 0x33] }], 0x03, 'can11')).toBeNull();
    expect(parseDtcs([{ ecu: '7E8', data: [0x47, 0] }], 0x03, 'can11')).toBeNull();
  });

  it('never invents a description', () => {
    expect(describeDtc('P0301')).toBe('Cylinder 1 misfire');
    expect(describeDtc('P1234')).toMatch('Maker-specific');
    expect(describeDtc('B0001')).toBe('No description available');
  });
});

describe('readiness', () => {
  it('reads the light, count and only the monitors the car has', () => {
    const result = parseReadiness([{ ecu: '7E8', data: [0x41, 0x01, 0x82, 0x17, 0x21, 0x20] }]);
    expect(result).toEqual({
      mil: true,
      dtcCount: 2,
      monitors: [
        { name: 'Misfire', complete: false },
        { name: 'Fuel system', complete: true },
        { name: 'Components', complete: true },
        { name: 'Catalyst', complete: true },
        { name: 'Oxygen sensor', complete: false },
      ],
    });
  });

  it('uses diesel monitor names for diesel engines', () => {
    const result = parseReadiness([{ ecu: '7E8', data: [0x41, 0x01, 0, 0x08, 0x40, 0] }]);
    expect(result?.monitors).toEqual([{ name: 'Particulate filter', complete: true }]);
  });
});

async function connect(scenario: SimScenario) {
  const sim = new SimulatedElm327Transport({ scenario, chunkSize: 20 });
  const manager = new ConnectionManager(sim);
  await manager.connect({ id: 's', name: 'Sim', kind: 'ble', simulated: true });
  return { sim, manager, client: manager.getClient()! };
}

describe('diagnostic session', () => {
  it('reads codes, readiness and the freeze frame, then restores headers', async () => {
    const { sim, manager, client } = await connect('faults');
    const live = client.send('010C');
    const result = await readDiagnostics(client, 'can11');
    const after = await client.send('010C');
    if (!result.ok) throw new Error(result.error);

    const { stored, pending, permanent, readiness, freeze } = result.value;
    expect(stored).toMatchObject({ status: 'ok', value: [{ code: 'P0301' }, { code: 'P0171' }, { code: 'P0420' }] });
    expect(pending).toMatchObject({ value: [{ code: 'P0442' }] });
    expect(permanent).toEqual({ status: 'ok', value: [] });
    expect(readiness).toMatchObject({ value: { mil: true, dtcCount: 3 } });
    expect(freeze).toMatchObject({ value: { code: 'P0301', values: [{ value: 83 }, { value: 1726 }] } });

    // Live requests before and after are never answered with headers.
    expect((await live).lines).toEqual(['410C1AF8']);
    expect(after.lines).toEqual(['410C1AF8']);
    expect(sim.overlaps).toBe(0);
    await manager.disconnect();
  });

  it('keeps live requests waiting until headers are off again', async () => {
    const { sim, manager, client } = await connect('faults');
    const reading = readDiagnostics(client, 'can11');
    const live = client.send('010D');
    await Promise.all([reading, live]);
    expect(sim.commands.indexOf('010D')).toBeGreaterThan(sim.commands.lastIndexOf('ATH0'));
    await manager.disconnect();
  });

  it('clears codes and shows what the car says afterwards', async () => {
    const { manager, client } = await connect('faults');
    expect(await clearDiagnostics(client, 'can11')).toEqual({ ok: true, value: 'cleared' });
    const result = await readDiagnostics(client, 'can11');
    if (!result.ok) throw new Error(result.error);
    expect(result.value.stored).toEqual({ status: 'ok', value: [] });
    expect(result.value.freeze).toEqual({ status: 'ok', value: null });
    await manager.disconnect();
  });
});
