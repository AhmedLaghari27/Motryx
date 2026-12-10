import type { TileConfig } from '@/core/dashboard/model';
import { initialState, newTile } from '@/core/dashboard/model';
import { useDashboardStore } from '@/state/dashboard.store';

let n = 0;
export const testId = (prefix: string) => `${prefix}_t${(n += 1)}`;

/** Puts the dashboard store in the loaded state with one page holding these sensors. */
export function setCockpit(sensors: (string | TileConfig)[]) {
  const tiles = sensors.map((s) => (typeof s === 'string' ? newTile(s) : s));
  useDashboardStore.setState({ status: 'ready', state: initialState(testId, tiles), notice: null, saveFailed: false });
}
