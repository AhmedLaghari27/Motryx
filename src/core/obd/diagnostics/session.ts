// Fault-code requests. Headers are switched on only while these run, and the whole exchange holds
// the adapter, so live polling can never read a reply in the wrong format.
import type { Elm327Client, Send } from '../adapter/Elm327Client';
import type { CommandResult } from '../adapter/responses';
import { decodeSensorBytes, hex2 } from '../decoder/mode01';
import { getSensorByPid } from '../pid-registry/registry';
import { parseDtcs, type Dtc } from './dtc';
import { parseFrames, type Bus, type EcuMessage } from './frames';
import { parseReadiness, type Readiness } from './readiness';

/**
 * ok:          the car answered
 * unsupported: the car refused this request
 * no-answer:   silence. This does NOT mean "no codes".
 * error:       the reply was incomplete or unreadable
 */
export type Answer<T> = { status: 'ok'; value: T } | { status: 'unsupported' | 'no-answer' | 'error' };

export type FreezeValue = { sensorId: string; label: string; value: number; unit: string; decimals: number };
export type FreezeFrame = { code: string; ecu: string; values: FreezeValue[] };

export type DiagnosticReport = {
  readiness: Answer<Readiness>;
  stored: Answer<Dtc[]>;
  pending: Answer<Dtc[]>;
  permanent: Answer<Dtc[]>;
  /** null: no control unit holds a freeze frame */
  freeze: Answer<FreezeFrame | null>;
};

export type ClearResult = 'cleared' | 'partly' | 'refused' | 'failed';

export type SessionResult<T> = { ok: true; value: T } | { ok: false; error: 'HEADERS_UNAVAILABLE' | 'RESTORE_FAILED' };

const TIMEOUT_MS = 5000;
const FREEZE_PIDS = [0x04, 0x05, 0x06, 0x07, 0x0b, 0x0c, 0x0d, 0x0f, 0x11];

const accepted = (r: CommandResult) => r.ok && r.lines.some((l) => l.trim().toUpperCase() === 'OK');

async function withHeaders<T>(client: Elm327Client, work: (send: Send) => Promise<T>): Promise<SessionResult<T>> {
  return client.exclusive(async (send) => {
    let value: T | undefined;
    const on = accepted(await send('ATH1'));
    try {
      if (on) value = await work(send);
    } finally {
      // Live values are read with headers off, so this must succeed.
      if (!accepted(await send('ATH0')) && !accepted(await send('ATH0'))) {
        return { ok: false, error: 'RESTORE_FAILED' } as const;
      }
    }
    return on ? ({ ok: true, value: value as T } as const) : ({ ok: false, error: 'HEADERS_UNAVAILABLE' } as const);
  });
}

/** Sends one request and separates real answers from refusals ("7F service reason"). */
async function request(send: Send, command: string, bus: Bus): Promise<Answer<EcuMessage[]>> {
  const reply = await send(command, { timeoutMs: TIMEOUT_MS });
  if (!reply.ok) {
    return { status: reply.error === 'NO_DATA' ? 'no-answer' : 'error' };
  }
  const frames = parseFrames(reply.lines, bus);
  if (!frames.ok) return { status: 'error' };
  const positive = frames.messages.filter((m) => m.data[0] !== 0x7f);
  if (positive.length > 0) return { status: 'ok', value: positive };
  // 0x78 means "still working", which is not a refusal.
  return { status: frames.messages.every((m) => m.data[2] === 0x78) ? 'no-answer' : 'unsupported' };
}

function map<A, B>(answer: Answer<A>, parse: (value: A) => B | null): Answer<B> {
  if (answer.status !== 'ok') return answer;
  const value = parse(answer.value);
  return value === null ? { status: 'error' } : { status: 'ok', value };
}

/** Service 02, frame 0: the code that caused the snapshot, then a few values saved with it. */
async function readFreezeFrame(send: Send, bus: Bus): Promise<Answer<FreezeFrame | null>> {
  const answer = await request(send, '020200', bus);
  if (answer.status !== 'ok') return answer;

  let holder: Dtc | null = null;
  for (const { ecu, data } of answer.value) {
    const [mode, pid, , a, b] = data;
    if (mode !== 0x42 || pid !== 0x02 || a === undefined || b === undefined) return { status: 'error' };
    const found = parseDtcs([{ ecu, data: [0x43, a, b] }], 0x03, 'legacy');
    holder ??= found?.[0] ?? null;
  }
  if (!holder) return { status: 'ok', value: null };

  const values: FreezeValue[] = [];
  for (const pid of FREEZE_PIDS) {
    const sensor = getSensorByPid(pid);
    if (!sensor) continue;
    const reply = await request(send, `02${hex2(pid)}00`, bus);
    if (reply.status !== 'ok') continue; // not saved by this car
    const data = reply.value.find((m) => m.ecu === holder.ecu)?.data;
    if (!data || data[0] !== 0x42 || data[1] !== pid) continue;
    const decoded = decodeSensorBytes(sensor, data.slice(3, 3 + sensor.bytes));
    if (decoded.ok) {
      values.push({ sensorId: sensor.id, label: sensor.label, value: decoded.value, unit: sensor.unit, decimals: sensor.decimals });
    }
  }
  return { status: 'ok', value: { code: holder.code, ecu: holder.ecu, values } };
}

export function readDiagnostics(client: Elm327Client, bus: Bus): Promise<SessionResult<DiagnosticReport>> {
  return withHeaders(client, async (send) => {
    const codes = async (service: number) =>
      map(await request(send, hex2(service), bus), (m) => parseDtcs(m, service, bus));
    return {
      readiness: map(await request(send, '0101', bus), parseReadiness),
      stored: await codes(0x03),
      pending: await codes(0x07),
      permanent: await codes(0x0a),
      freeze: await readFreezeFrame(send, bus),
    };
  });
}

/** Service 04. Destructive: erases codes, freeze frame and readiness results. */
export function clearDiagnostics(client: Elm327Client, bus: Bus): Promise<SessionResult<ClearResult>> {
  return withHeaders(client, async (send): Promise<ClearResult> => {
    const reply = await send('04', { timeoutMs: TIMEOUT_MS });
    if (!reply.ok) return 'failed';
    const frames = parseFrames(reply.lines, bus);
    if (!frames.ok) return 'failed';
    const done = frames.messages.filter((m) => m.data[0] === 0x44);
    const refused = frames.messages.filter((m) => m.data[0] === 0x7f && m.data[2] !== 0x78);
    if (done.length === 0) return refused.length > 0 ? 'refused' : 'failed';
    return refused.length > 0 ? 'partly' : 'cleared';
  });
}
