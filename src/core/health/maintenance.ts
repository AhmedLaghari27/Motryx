import type { MaintenanceKind, MaintenanceRecord } from './types';

export const MAINTENANCE_KINDS: { kind: MaintenanceKind; label: string }[] = [
  { kind: 'oil', label: 'Oil and filter' },
  { kind: 'tyres', label: 'Tyres' },
  { kind: 'brakes', label: 'Brakes' },
  { kind: 'battery', label: 'Battery' },
  { kind: 'air-filter', label: 'Air filter' },
  { kind: 'coolant', label: 'Coolant' },
  { kind: 'spark-plugs', label: 'Spark plugs' },
  { kind: 'service', label: 'General service' },
  { kind: 'inspection', label: 'Inspection' },
  { kind: 'other', label: 'Other' },
];

export const kindLabel = (kind: MaintenanceKind) => MAINTENANCE_KINDS.find((k) => k.kind === kind)?.label ?? 'Other';

export const LIMITS = { title: 40, notes: 300, maxKm: 2_000_000, dueSoonDays: 30, dueSoonKm: 1000 } as const;

// ---- dates (plain YYYY-MM-DD, no time zones) --------------------------------------------------

const DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

export function isValidDate(text: string): boolean {
  const m = DATE.exec(text);
  if (!m) return false;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  if (y < 1950 || y > 2100) return false;
  const date = new Date(Date.UTC(y, mo - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === mo - 1 && date.getUTCDate() === d;
}

export function todayISO(now: number): string {
  const d = new Date(now);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

const dayNumber = (iso: string) => {
  const m = DATE.exec(iso) as RegExpExecArray;
  return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) / 86_400_000;
};

export const daysBetween = (fromISO: string, toISO: string) => dayNumber(toISO) - dayNumber(fromISO);

// ---- checking a form --------------------------------------------------------------------------

export type MaintenanceInput = {
  kind: MaintenanceKind;
  title: string;
  doneOn: string;
  odometerKm: number | null;
  notes: string;
  nextDueOn: string;
  nextDueKm: number | null;
};

export type MaintenanceErrors = Partial<Record<'title' | 'doneOn' | 'odometerKm' | 'notes' | 'nextDueOn' | 'nextDueKm', string>>;

/** Everything is the person's own entry, so everything is checked and nothing is guessed. */
export function validateMaintenance(input: MaintenanceInput, today: string): MaintenanceErrors {
  const errors: MaintenanceErrors = {};
  if (input.title.trim().length === 0) errors.title = 'Give this a name, such as "Oil change".';
  if (input.title.length > LIMITS.title) errors.title = `Keep the name under ${LIMITS.title} characters.`;
  if (!isValidDate(input.doneOn)) errors.doneOn = 'Use a real date as YYYY-MM-DD, like 2026-03-14.';
  else if (input.doneOn > today) errors.doneOn = 'This is the date it was done, so it cannot be in the future.';
  if (input.odometerKm !== null && !(input.odometerKm >= 0 && input.odometerKm <= LIMITS.maxKm)) {
    errors.odometerKm = 'Enter a distance between 0 and 2,000,000.';
  }
  if (input.notes.length > LIMITS.notes) errors.notes = `Keep notes under ${LIMITS.notes} characters.`;
  if (input.nextDueOn !== '') {
    if (!isValidDate(input.nextDueOn)) errors.nextDueOn = 'Use a real date as YYYY-MM-DD, or leave it empty.';
    else if (isValidDate(input.doneOn) && input.nextDueOn <= input.doneOn) errors.nextDueOn = 'The next due date must be after it was done.';
  }
  if (input.nextDueKm !== null) {
    if (!(input.nextDueKm > 0 && input.nextDueKm <= LIMITS.maxKm)) errors.nextDueKm = 'Enter a distance between 1 and 2,000,000.';
    else if (input.odometerKm !== null && input.nextDueKm <= input.odometerKm) errors.nextDueKm = 'The next due distance must be above the odometer reading.';
  }
  return errors;
}

// ---- what is due ------------------------------------------------------------------------------

export type DueStatus = 'overdue' | 'due-soon' | 'later';

export type DueItem = {
  record: MaintenanceRecord;
  status: DueStatus;
  /** Plain reasons the status was chosen, in the units stored (km). The screen words them. */
  byDate: { dueOn: string; daysLeft: number } | null;
  byDistance: { dueKm: number; kmLeft: number } | null;
};

export type LatestOdometer = { km: number; on: string };

/** The odometer from the most recent entry that has one. Never estimated. */
export function latestOdometer(records: readonly MaintenanceRecord[]): LatestOdometer | null {
  let best: MaintenanceRecord | null = null;
  for (const r of records) {
    if (r.odometerKm === null) continue;
    if (!best || r.doneOn > best.doneOn || (r.doneOn === best.doneOn && r.createdAt > best.createdAt)) best = r;
  }
  return best && best.odometerKm !== null ? { km: best.odometerKm, on: best.doneOn } : null;
}

const groupKey = (r: MaintenanceRecord) => (r.kind === 'other' ? `other:${r.title.trim().toLowerCase()}` : r.kind);

/**
 * For each kind of job, only the newest record counts: once it is done again, the old reminder is
 * finished. A distance reminder is judged by the last odometer the person entered, which may be old,
 * so it can say "overdue" for certain but only "not due yet by your last entry" otherwise.
 */
export function dueItems(records: readonly MaintenanceRecord[], today: string): DueItem[] {
  const newest = new Map<string, MaintenanceRecord>();
  for (const r of records) {
    const key = groupKey(r);
    const current = newest.get(key);
    if (!current || r.doneOn > current.doneOn || (r.doneOn === current.doneOn && r.createdAt > current.createdAt)) newest.set(key, r);
  }
  const odo = latestOdometer(records);
  const items: DueItem[] = [];
  for (const record of newest.values()) {
    if (record.nextDueOn === null && record.nextDueKm === null) continue;
    const byDate = record.nextDueOn !== null ? { dueOn: record.nextDueOn, daysLeft: daysBetween(today, record.nextDueOn) } : null;
    const byDistance = record.nextDueKm !== null && odo ? { dueKm: record.nextDueKm, kmLeft: record.nextDueKm - odo.km } : null;

    let status: DueStatus = 'later';
    if ((byDate && byDate.daysLeft < 0) || (byDistance && byDistance.kmLeft <= 0)) status = 'overdue';
    else if ((byDate && byDate.daysLeft <= LIMITS.dueSoonDays) || (byDistance && byDistance.kmLeft <= LIMITS.dueSoonKm)) status = 'due-soon';
    items.push({ record, status, byDate, byDistance });
  }
  const order: Record<DueStatus, number> = { overdue: 0, 'due-soon': 1, later: 2 };
  return items.sort(
    (a, b) =>
      order[a.status] - order[b.status] ||
      (a.byDate?.daysLeft ?? Infinity) - (b.byDate?.daysLeft ?? Infinity) ||
      a.record.title.localeCompare(b.record.title),
  );
}
