import type { Elm327Client } from '../adapter/Elm327Client';
import type { CommandResult } from '../adapter/responses';
import { parseFrames } from '../diagnostics/frames';

// Provisional OBDb Honda-Civic definition (CC BY-SA 4.0). See docs/honda-cvt.md.
// Never substitute this for engine oil temperature or expose it as a confirmed measurement.
export type CvtResult =
  | { status: 'experimental'; celsius: number; timestamp: number }
  | { status: 'unavailable' | 'malformed' | 'adapter-error' | 'restore-failed' | 'protocol-unavailable' };

export function decodeCvtReply(lines: readonly string[]): CvtResult {
  const parsed = parseFrames(lines, 'can29');
  if (!parsed.ok) return { status: 'malformed' };
  const message = parsed.messages.find((m) => m.ecu === '18DAF11E' && m.data[0] === 0x62 && m.data[1] === 0x23 && m.data[2] === 0x01);
  if (!message) return { status: 'unavailable' };
  // Offset 26 in the DID payload, excluding the 62 23 01 response prefix.
  const raw = message.data[3 + 26];
  if (raw === undefined) return { status: 'malformed' };
  return { status: 'experimental', celsius: raw - 40, timestamp: Date.now() };
}

const accepted = (reply: CommandResult) => reply.ok && reply.lines.some((line) => line.trim().toUpperCase() === 'OK');

/** The queue lock includes restoration: standard polling never inherits the TCM address. */
export async function readHondaCvt(client: Elm327Client, protocol: string | null): Promise<CvtResult> {
  if (protocol !== '7' && protocol !== '9') return { status: 'protocol-unavailable' };
  return client.exclusive(async (send) => {
    let result: CvtResult = { status: 'adapter-error' };
    try {
      let ready = true;
      for (const command of ['ATCP18', 'ATSHDA1EF1', 'ATH1']) {
        if (!accepted(await send(command, { timeoutMs: 1500 }))) {
          ready = false;
          break;
        }
      }
      if (ready) {
        const reply = await send('222301', { timeoutMs: 4000 });
        result = reply.ok ? decodeCvtReply(reply.lines) : { status: reply.error === 'NO_DATA' ? 'unavailable' : 'adapter-error' };
      }
    } catch {
      result = { status: 'adapter-error' };
    } finally {
      let restored = true;
      for (const command of ['ATSHDB33F1', 'ATH0']) {
        try {
          if (!accepted(await send(command, { timeoutMs: 1500 })) && !accepted(await send(command, { timeoutMs: 1500 }))) restored = false;
        } catch {
          restored = false;
        }
      }
      if (!restored) {
        // Stop queued commands before the exclusive lock releases in an unknown adapter state.
        client.dispose();
        result = { status: 'restore-failed' };
      }
    }
    return result;
  });
}
