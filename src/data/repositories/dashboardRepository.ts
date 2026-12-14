import { z } from 'zod';
import type { KeyValueStorage } from '../kvStorage';
import { fromLegacy, initialState, repair, type DashboardState, type IdMaker } from '@/core/dashboard/model';

const KEY = 'motryx.dashboards.v1';

const tile = z.object({
  sensorId: z.string(),
  size: z.enum(['normal', 'wide']),
  style: z.enum(['tile', 'gauge', 'bar']),
  range: z.object({ min: z.number(), max: z.number() }).nullable(),
});
const page = z.object({ id: z.string(), name: z.string(), tiles: z.array(tile) });
const layout = z.object({ id: z.string(), name: z.string(), pages: z.array(page), activePageId: z.string() });
const schema = z.object({ version: z.literal(1), layouts: z.array(layout), activeLayoutId: z.string() });

/** The cockpit as it was before layouts existed: preferences held one list of sensors. */
export type LegacyCockpit = { dashboard: readonly string[]; wide: readonly string[] };

/**
 * Saved layouts, repaired if needed. Nothing saved yet starts from the old cockpit list, so nobody
 * loses the sensors they chose. Unreadable data gives a fresh layout, never a crash.
 */
export async function loadDashboards(
  storage: KeyValueStorage,
  legacy: LegacyCockpit,
  newId: IdMaker,
): Promise<DashboardState> {
  const raw = await storage.getItem(KEY); // I/O failures must not overwrite a saved layout with defaults
  try {
    if (raw) {
      const parsed = schema.safeParse(JSON.parse(raw));
      if (parsed.success) return repair(parsed.data, newId);
      return initialState(newId);
    }
  } catch {
    return initialState(newId);
  }
  return fromLegacy(legacy.dashboard, legacy.wide, newId);
}

export async function saveDashboards(storage: KeyValueStorage, state: DashboardState): Promise<void> {
  await storage.setItem(KEY, JSON.stringify(state));
}

export async function clearDashboards(storage: KeyValueStorage): Promise<void> {
  await storage.removeItem(KEY);
}
