// Parses replies taken with headers ON (ATH1) and spaces OFF (ATS0), so every control unit is kept
// apart and long replies are rebuilt. Anything incomplete is rejected, never shortened silently.
import { compactHex, hexToBytes } from '../adapter/responses';

export type EcuMessage = {
  /** Reply address of the control unit, for example "7E8" */
  ecu: string;
  data: number[];
};

export type FrameResult = { ok: true; messages: EcuMessage[] } | { ok: false };

export type Bus = 'can11' | 'can29' | 'legacy';

/** From the ATDPN protocol number. J1939 and user protocols are not OBD-II diagnostics. */
export function busFor(protocolNumber: string | null): Bus | null {
  switch (protocolNumber) {
    case '1':
    case '2':
    case '3':
    case '4':
    case '5':
      return 'legacy';
    case '6':
    case '8':
      return 'can11';
    case '7':
    case '9':
      return 'can29';
    default:
      return null;
  }
}

type Assembly = { data: number[]; length: number; next: number };

/** CAN replies use ISO 15765-2: single, first and consecutive frames, per control unit. */
function parseCan(lines: readonly string[], headerChars: number): FrameResult {
  const messages: EcuMessage[] = [];
  const open = new Map<string, Assembly>();

  for (const line of lines) {
    const hex = compactHex(line);
    const ecu = hex.slice(0, headerChars);
    const bytes = hexToBytes(hex.slice(headerChars));
    if (!/^[0-9A-F]+$/.test(ecu) || !bytes || bytes.length < 2) return { ok: false };
    const pci = bytes[0] ?? 0;
    const type = pci >> 4;

    if (type === 0) {
      const length = pci & 0x0f;
      if (length === 0 || bytes.length < length + 1) return { ok: false };
      messages.push({ ecu, data: bytes.slice(1, length + 1) });
    } else if (type === 1) {
      const length = ((pci & 0x0f) << 8) | (bytes[1] ?? 0);
      if (open.has(ecu)) return { ok: false };
      open.set(ecu, { data: bytes.slice(2), length, next: 1 });
    } else if (type === 2) {
      const assembly = open.get(ecu);
      if (!assembly || (pci & 0x0f) !== assembly.next) return { ok: false };
      assembly.data.push(...bytes.slice(1));
      assembly.next = (assembly.next + 1) % 16;
      if (assembly.data.length >= assembly.length) {
        messages.push({ ecu, data: assembly.data.slice(0, assembly.length) });
        open.delete(ecu);
      }
    } else {
      return { ok: false };
    }
  }
  return open.size === 0 && messages.length > 0 ? { ok: true, messages } : { ok: false };
}

/** J1850, ISO 9141 and KWP: three header bytes, the data, then one checksum byte. */
function parseLegacy(lines: readonly string[]): FrameResult {
  const messages: EcuMessage[] = [];
  for (const line of lines) {
    const bytes = hexToBytes(line);
    if (!bytes || bytes.length < 5) return { ok: false };
    const ecu = (bytes[2] ?? 0).toString(16).toUpperCase().padStart(2, '0'); // source address
    messages.push({ ecu, data: bytes.slice(3, -1) });
  }
  return messages.length > 0 ? { ok: true, messages } : { ok: false };
}

export function parseFrames(lines: readonly string[], bus: Bus): FrameResult {
  if (bus === 'legacy') return parseLegacy(lines);
  return parseCan(lines, bus === 'can11' ? 3 : 8);
}
