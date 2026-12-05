import type { Bus, EcuMessage } from './frames';

export type Dtc = { code: string; ecu: string };

const SYSTEMS = ['P', 'C', 'B', 'U'] as const;

/** Two bytes to a code: 0x01 0x33 is P0133. */
export function decodeDtc(a: number, b: number): string {
  const system = SYSTEMS[a >> 6] ?? 'P';
  const rest = ((a & 0x0f) * 256 + b).toString(16).toUpperCase().padStart(3, '0');
  return `${system}${(a >> 4) & 0x03}${rest}`;
}

/**
 * Reads codes from replies to services 03, 07 and 0A. CAN replies carry a count byte after the
 * service byte; older protocols do not and pad with 00 00. Returns null if a reply does not match.
 */
export function parseDtcs(messages: readonly EcuMessage[], service: number, bus: Bus): Dtc[] | null {
  const found: Dtc[] = [];
  const seen = new Set<string>();
  for (const { ecu, data } of messages) {
    if (data[0] !== service + 0x40) return null;
    const isCan = bus !== 'legacy';
    const pairs = data.slice(isCan ? 2 : 1);
    const count = isCan ? data[1] : undefined;
    if (isCan && (count === undefined || pairs.length < count * 2)) return null;
    const end = count === undefined ? pairs.length - 1 : count * 2 - 1;

    for (let i = 0; i < end; i += 2) {
      const a = pairs[i] ?? 0;
      const b = pairs[i + 1] ?? 0;
      if (a === 0 && b === 0) continue; // padding
      const code = decodeDtc(a, b);
      if (!seen.has(`${ecu}:${code}`)) found.push({ code, ecu });
      seen.add(`${ecu}:${code}`);
    }
  }
  return found;
}
