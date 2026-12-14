import { z } from 'zod';
import type { KeyValueStorage } from '../kvStorage';

const KEY = 'motryx.prefs.v1';

const schema = z.object({
  version: z.literal(1),
  unitSystem: z.enum(['metric', 'imperial']),
  favorites: z.array(z.string()),
  // The cockpit before layouts existed (builds 7 to 14). Only read once, to move it into the first
  // layout; the dashboard store owns the cockpit now.
  dashboard: z.array(z.string()),
  // Cockpit sensors shown double width. Added in build 7.
  wide: z.array(z.string()).default([]),
  // How often the car is asked for values. Added in build 10.
  pollSpeed: z.enum(['gentle', 'normal', 'fast']).default('normal'),
  // Whether each reading of fault codes is kept for history. Added in build 16; on unless turned off.
  keepCodeHistory: z.boolean().default(true),
  // Added in build 4b. The default keeps preferences saved by earlier builds valid.
  // "kind" was added in build 11; adapters saved before that were all BLE.
  lastAdapter: z
    .object({ id: z.string(), name: z.string().nullable(), kind: z.enum(['ble', 'classic']).default('ble') })
    .nullable()
    .default(null),
});

export type Preferences = z.infer<typeof schema>;

export const DEFAULT_PREFERENCES: Preferences = { version: 1, unitSystem: 'metric', favorites: [], dashboard: [], lastAdapter: null, wide: [], pollSpeed: 'normal', keepCodeHistory: true };

/** Missing, unreadable or invalid data gives the defaults, never a crash. */
export async function loadPreferences(storage: KeyValueStorage): Promise<Preferences> {
  try {
    const raw = await storage.getItem(KEY);
    if (!raw) return DEFAULT_PREFERENCES;
    const parsed = schema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : DEFAULT_PREFERENCES;
  } catch {
    return DEFAULT_PREFERENCES;
  }
}

export async function savePreferences(storage: KeyValueStorage, prefs: Preferences): Promise<void> {
  await storage.setItem(KEY, JSON.stringify(prefs));
}

export async function clearPreferences(storage: KeyValueStorage): Promise<void> {
  await storage.removeItem(KEY);
}
