import { useConnectionStore } from './connection.store';
import { useDiagnosticsStore } from './diagnostics.store';
import { usePerformanceStore } from './performance.store';
import { useRunHistoryStore } from './runHistory.store';
import { getDatabase } from '@/data/database/database';
import { eraseAllRows } from '@/data/repositories/dataRepository';
import { deleteAllSessions } from '@/data/repositories/sessionRepository';
import { useDashboardStore } from './dashboard.store';
import { useHealthStore } from './health.store';
import { useOnboardingStore } from './onboarding.store';
import { usePreferencesStore } from './preferences.store';
import { useRecordingStore } from './recording.store';
import { useVehicleStore } from './vehicle.store';

/** Deletes recorded sessions only. Recording stops first so nothing is written afterwards. */
export async function eraseSessions(): Promise<boolean> {
  try {
    await useRecordingStore.getState().stop();
    await deleteAllSessions(await getDatabase());
    return true;
  } catch (error) {
    console.warn('Could not delete sessions', error);
    return false;
  }
}

/** Deletes everything Motryx keeps on this phone, then shows the welcome screens again. */
export async function eraseEverything(): Promise<boolean> {
  try {
    useDiagnosticsStore.getState().reset();
    await useConnectionStore.getState().manager?.disconnect();
    await useHealthStore.getState().flush();
    await useRecordingStore.getState().stop();
    usePerformanceStore.getState().cancel();
    usePerformanceStore.getState().reset();
    await useRunHistoryStore.getState().flush();
    await eraseAllRows(await getDatabase());
    useRunHistoryStore.getState().clearMemory();
    await usePreferencesStore.getState().reset();
    await useDashboardStore.getState().reset();
    useHealthStore.getState().clear();
    await useVehicleStore.getState().load();
    await useOnboardingStore.getState().reopen();
    return true;
  } catch (error) {
    console.warn('Could not erase data', error);
    return false;
  }
}
