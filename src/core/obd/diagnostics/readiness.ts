import type { EcuMessage } from './frames';

export type Monitor = { name: string; complete: boolean };

export type Readiness = {
  /** Check-engine light commanded on by any control unit */
  mil: boolean;
  /** Confirmed codes the control units say they hold */
  dtcCount: number;
  /** Only the monitors this car says it has */
  monitors: Monitor[];
};

type Slot = readonly [bit: number, name: string];

const CONTINUOUS: Slot[] = [[0, 'Misfire'], [1, 'Fuel system'], [2, 'Components']];
const SPARK: Slot[] = [
  [0, 'Catalyst'], [1, 'Heated catalyst'], [2, 'Evaporative system'], [3, 'Secondary air'],
  [5, 'Oxygen sensor'], [6, 'Oxygen sensor heater'], [7, 'EGR or valve timing'],
];
const DIESEL: Slot[] = [
  [0, 'NMHC catalyst'], [1, 'NOx aftertreatment'], [3, 'Boost pressure'], [5, 'Exhaust gas sensor'],
  [6, 'Particulate filter'], [7, 'EGR or valve timing'],
];

const has = (byte: number, bit: number) => (byte & (1 << bit)) !== 0;

/** Combines the replies to "01 01". A monitor is complete only if every unit that has it says so. */
export function parseReadiness(messages: readonly EcuMessage[]): Readiness | null {
  let mil = false;
  let dtcCount = 0;
  const monitors = new Map<string, boolean>();
  const add = (name: string, complete: boolean) => monitors.set(name, (monitors.get(name) ?? true) && complete);

  for (const { data } of messages) {
    const [mode, pid, a, b, c, d] = data;
    if (mode !== 0x41 || pid !== 0x01 || a === undefined || b === undefined || c === undefined || d === undefined) {
      return null;
    }
    mil ||= has(a, 7);
    dtcCount += a & 0x7f;
    // In byte B, bits 0-2 mean "has it" and bits 4-6 mean "not finished yet".
    for (const [bit, name] of CONTINUOUS) if (has(b, bit)) add(name, !has(b, bit + 4));
    for (const [bit, name] of has(b, 3) ? DIESEL : SPARK) if (has(c, bit)) add(name, !has(d, bit));
  }
  if (messages.length === 0) return null;
  return { mil, dtcCount, monitors: [...monitors].map(([name, complete]) => ({ name, complete })) };
}
