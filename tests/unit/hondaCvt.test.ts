import type { Elm327Client, Send } from '@/core/obd/adapter/Elm327Client';
import type { CommandResult } from '@/core/obd/adapter/responses';
import { decodeCvtReply, readHondaCvt } from '@/core/obd/honda/cvt';

function frames(raw = 120, ecu = '18DAF11E'): string[] {
  const payload = [0x62, 0x23, 0x01, ...Array<number>(27).fill(0)];
  payload[29] = raw;
  const hex = (bytes: number[]) => bytes.map((byte) => byte.toString(16).padStart(2, '0')).join('').toUpperCase();
  const lines = [ecu + hex([0x10, payload.length, ...payload.slice(0, 6)])];
  for (let i = 6, seq = 1; i < payload.length; i += 7, seq++) {
    lines.push(ecu + hex([0x20 | seq, ...payload.slice(i, i + 7)]));
  }
  return lines;
}

const ok: CommandResult = { ok: true, lines: ['OK'] };
function fake(overrides: Record<string, CommandResult> = {}) {
  const send = jest.fn<ReturnType<Send>, Parameters<Send>>(async (command) =>
    overrides[command] ?? (command === '222301' ? { ok: true, lines: frames() } : ok));
  const dispose = jest.fn();
  const exclusive = jest.fn(async (work: (send: Send) => Promise<unknown>) => work(send));
  const client = { exclusive, dispose } as unknown as Elm327Client;
  return { client, send, dispose, exclusive };
}

describe('provisional Honda CVT profile', () => {
  it('decodes only the exact transmission response and marks it experimental', () => {
    expect(decodeCvtReply(frames())).toMatchObject({ status: 'experimental', celsius: 80 });
    expect(decodeCvtReply(frames(0))).toMatchObject({ celsius: -40 });
    expect(decodeCvtReply(frames(255))).toMatchObject({ celsius: 215 });
    expect(decodeCvtReply(frames(120, '18DAF110'))).toEqual({ status: 'unavailable' });
  });

  it('does not decode incomplete or unrelated data', () => {
    expect(decodeCvtReply(frames().slice(0, -1))).toEqual({ status: 'malformed' });
    expect(decodeCvtReply(['18DAF11E037F2231'])).toEqual({ status: 'unavailable' });
    expect(decodeCvtReply(['18DAF11E0462230100'])).toEqual({ status: 'malformed' });
  });

  it('holds the lock until standard polling settings are restored', async () => {
    const { client, send, exclusive } = fake();
    expect(await readHondaCvt(client, '7')).toMatchObject({ status: 'experimental', celsius: 80 });
    expect(exclusive).toHaveBeenCalledTimes(1);
    expect(send.mock.calls.map(([command]) => command)).toEqual([
      'ATCP18', 'ATSHDA1EF1', 'ATH1', '222301', 'ATSHDB33F1', 'ATH0',
    ]);
  });

  it('does not send Honda requests on unsupported protocols', async () => {
    const { client, send } = fake();
    expect(await readHondaCvt(client, '6')).toEqual({ status: 'protocol-unavailable' });
    expect(send).not.toHaveBeenCalled();
  });

  it('restores settings after a setup refusal or no-data reply', async () => {
    const noData: CommandResult = { ok: false, error: 'NO_DATA', lines: ['NO DATA'] };
    for (const command of ['ATH1', '222301']) {
      const { client, send } = fake({ [command]: noData });
      const result = await readHondaCvt(client, '7');
      expect(result.status).toBe(command === 'ATH1' ? 'adapter-error' : 'unavailable');
      expect(send.mock.calls.slice(-2).map(([c]) => c)).toEqual(['ATSHDB33F1', 'ATH0']);
      if (command === 'ATH1') expect(send.mock.calls.map(([c]) => c)).not.toContain('222301');
    }
  });

  it('disposes the client if restoring the standard header fails twice', async () => {
    const { client, send, dispose } = fake({ ATSHDB33F1: { ok: false, error: 'TIMEOUT', lines: [] } });
    expect(await readHondaCvt(client, '7')).toEqual({ status: 'restore-failed' });
    expect(send.mock.calls.filter(([c]) => c === 'ATSHDB33F1')).toHaveLength(2);
    expect(dispose).toHaveBeenCalledTimes(1);
  });
});
