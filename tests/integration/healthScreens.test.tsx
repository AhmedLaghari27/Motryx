/* eslint-disable @typescript-eslint/no-require-imports -- jest.mock factories must use require */
import React from 'react';
import { Alert, Share } from 'react-native';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import type { SqlDatabase } from '@/data/database/types';
import { DEFAULT_PREFERENCES } from '@/data/repositories/preferencesRepository';
import { saveDiagnosticRead, saveMaintenance } from '@/data/repositories/healthRepository';
import { appendSamples, createSession, finishSession } from '@/data/repositories/sessionRepository';
import { HealthScreen } from '@/features/health/HealthScreen';
import { MaintenanceFormScreen } from '@/features/health/MaintenanceFormScreen';
import { MaintenanceScreen } from '@/features/health/MaintenanceScreen';
import { TrendsScreen } from '@/features/health/TrendsScreen';
import { useHealthStore } from '@/state/health.store';
import { usePreferencesStore } from '@/state/preferences.store';
import { useVehicleStore } from '@/state/vehicle.store';
import { createMigratedDb } from '../helpers/sqlDb';

let mockDb: SqlDatabase;
const mockNavigate = jest.fn();
const mockGoBack = jest.fn();
const mockSetParams = jest.fn();
let mockParams: Record<string, unknown> = {};

jest.mock('@/data/database/database', () => ({ getDatabase: async () => mockDb }));
jest.mock('@/data/kvStorage', () => ({
  kvStorage: { getItem: async () => null, setItem: async () => undefined, removeItem: async () => undefined },
}));
jest.mock('react-native-reanimated', () => {
  const { View } = require('react-native');
  return {
    __esModule: true,
    default: { View, createAnimatedComponent: (c: unknown) => c },
    useReducedMotion: () => true,
    useSharedValue: (value: unknown) => ({ value, get: () => value, set: () => undefined }),
    useAnimatedStyle: () => ({}),
    cancelAnimation: () => undefined,
    withTiming: (v: unknown) => v,
    withRepeat: (v: unknown) => v,
    withSequence: (v: unknown) => v,
    Easing: { inOut: () => undefined, out: () => undefined },
  };
});
jest.mock('@react-navigation/native', () => {
  const React = require('react');
  return {
    useFocusEffect: (effect: () => void | (() => void)) => React.useEffect(effect, [effect]),
    useNavigation: () => ({ navigate: mockNavigate, goBack: mockGoBack, setParams: mockSetParams }),
    useRoute: () => ({ params: mockParams }),
  };
});
jest.mock('@/theme/ThemeProvider', () => {
  const { colorsByMode } = jest.requireActual('@/theme/tokens');
  return { useTheme: () => ({ mode: 'night', colors: colorsByMode.night }) };
});

const vehicle = (id: string, nickname: string) => ({ id, nickname, make: null, model: null, year: null, createdAt: 1, updatedAt: 1 });
const day = (m: number, d: number) => new Date(2026, m - 1, d, 10).getTime();
const read = (id: string, readAt: number, codes: string[], vehicleId = 'v1') => ({
  id,
  vehicleId,
  vehicleName: 'Corolla',
  readAt,
  simulated: false,
  answered: { stored: true, pending: true, permanent: false },
  findings: codes.map((code) => ({ code, list: 'stored' as const })),
});
const oil = {
  id: 'm1',
  vehicleId: 'v1',
  kind: 'oil' as const,
  title: 'Oil change',
  doneOn: '2026-01-10',
  odometerKm: 80000,
  notes: 'Synthetic',
  nextDueOn: '2026-02-10',
  nextDueKm: null,
  createdAt: 1,
};

async function session(id: string, startedAt: number, avg: number, vehicleId = 'v1') {
  await createSession(mockDb, { id, vehicleId, vehicleName: 'Corolla', adapterName: null, simulated: false, startedAt });
  await appendSamples(mockDb, id, Array.from({ length: 25 }, (_, i) => ({ sensorId: 'temp.coolant', t: i, value: avg + (i % 2) })));
  await finishSession(mockDb, id, startedAt + 100, 'stopped');
}

beforeEach(async () => {
  mockDb = await createMigratedDb();
  mockParams = { vehicleId: 'v1' };
  jest.clearAllMocks();
  jest.restoreAllMocks();
  useHealthStore.getState().clear();
  useHealthStore.setState({ includeSimulated: false });
  usePreferencesStore.setState({ prefs: DEFAULT_PREFERENCES });
  useVehicleStore.setState({ vehicles: [vehicle('v1', 'Corolla')], activeId: 'v1', status: 'ready' });
  jest.spyOn(console, 'warn').mockImplementation(() => undefined);
});

const settle = () => act(async () => new Promise((r) => setTimeout(r, 0)));

describe('HealthScreen', () => {
  it('asks for a vehicle when there is none', async () => {
    useVehicleStore.setState({ vehicles: [], activeId: null });
    mockParams = {};
    await render(<HealthScreen />);
    expect(screen.getByText('Add a vehicle first')).toBeTruthy();
  });

  it('says plainly there is nothing saved yet, without implying all is well', async () => {
    await render(<HealthScreen />);
    await settle();
    expect(screen.getByText(/No code readings are saved for this vehicle yet/)).toBeTruthy();
    expect(screen.getByText(/No maintenance records yet/)).toBeTruthy();
    expect(screen.getByText(/Trends appear after you record at least two sessions/)).toBeTruthy();
    expect(screen.queryByText(/No codes were listed/)).toBeNull();
  });

  it('summarises codes, reminders and trends from what is saved, with the notes', async () => {
    await saveDiagnosticRead(mockDb, read('a', day(3, 1), ['P0301']));
    await saveDiagnosticRead(mockDb, read('b', day(3, 9), ['P0301']));
    await saveMaintenance(mockDb, oil);
    await render(<HealthScreen />);
    await settle();
    expect(screen.getByText(/P0301: seen on 2 separate days/)).toBeTruthy();
    expect(screen.getByText(/Still listed in the latest reading/)).toBeTruthy();
    expect(screen.getByText(/Overdue: Oil change was due on 2026-02-10/)).toBeTruthy();
    expect(screen.getByText('1 overdue')).toBeTruthy();
    expect(screen.getByText(/not a diagnosis/)).toBeTruthy();
  });

  it('shares the report as text and each table as CSV, and disables empty ones', async () => {
    const share = jest.spyOn(Share, 'share').mockResolvedValue({ action: 'sharedAction', activityType: undefined });
    await render(<HealthScreen />);
    await settle();
    expect(screen.getByLabelText('Share fault codes (CSV)').props.accessibilityState?.disabled).toBe(true);
    expect(screen.getByLabelText('Share maintenance (CSV)').props.accessibilityState?.disabled).toBe(true);

    await saveDiagnosticRead(mockDb, read('a', day(3, 1), ['P0301']));
    await saveMaintenance(mockDb, oil);
    await act(async () => useHealthStore.getState().load('v1'));
    await fireEvent.press(screen.getByLabelText('Share report'));
    expect(share.mock.calls[0]![0].message).toContain('Motryx vehicle report: Corolla');
    await fireEvent.press(screen.getByLabelText('Share fault codes (CSV)'));
    expect(share.mock.calls[1]![0].message).toContain('read_on,vehicle,code,list');
    await fireEvent.press(screen.getByLabelText('Share maintenance (CSV)'));
    expect(share.mock.calls[2]![0].message).toContain('Oil and filter');
  });

  it('tells the person when sharing fails', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    jest.spyOn(Share, 'share').mockRejectedValue(new Error('nope'));
    await render(<HealthScreen />);
    await settle();
    await fireEvent.press(screen.getByLabelText('Share report'));
    await settle();
    expect(alert).toHaveBeenCalledWith('Could not share', expect.any(String));
  });

  it('asks before deleting code history, then deletes only that', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    await saveDiagnosticRead(mockDb, read('a', day(3, 1), ['P0301']));
    await saveMaintenance(mockDb, oil);
    await render(<HealthScreen />);
    await settle();
    await fireEvent.press(screen.getByLabelText('Delete fault code history'));
    expect(alert).toHaveBeenCalledTimes(1);
    expect(useHealthStore.getState().reads).toHaveLength(1);
    await act(async () => alert.mock.calls[0]![2]!.find((b) => b.text === 'Delete')!.onPress!());
    expect(useHealthStore.getState().reads).toEqual([]);
    expect(useHealthStore.getState().records).toHaveLength(1);
  });

  it('hides simulator readings until asked, and labels them when shown', async () => {
    await saveDiagnosticRead(mockDb, { ...read('s', day(3, 1), ['P0171']), simulated: true });
    await render(<HealthScreen />);
    await settle();
    expect(screen.queryByText(/P0171/)).toBeNull();
    await fireEvent.press(screen.getByLabelText('Include simulator data'));
    await settle();
    expect(screen.getByText(/P0171/)).toBeTruthy();
    expect(screen.getByText('Simulator data is not from a real car')).toBeTruthy();
  });

  it('switches vehicle through the route and keeps their data apart', async () => {
    useVehicleStore.setState({ vehicles: [vehicle('v1', 'Corolla'), vehicle('v2', 'Civic')], activeId: 'v1' });
    await saveDiagnosticRead(mockDb, read('a', day(3, 1), ['P0301']));
    await saveDiagnosticRead(mockDb, read('b', day(3, 2), ['P0420'], 'v2'));
    await render(<HealthScreen />);
    await settle();
    expect(screen.getByText(/P0301/)).toBeTruthy();
    expect(screen.queryByText(/P0420/)).toBeNull();
    await fireEvent.press(screen.getByText('Civic'));
    expect(mockSetParams).toHaveBeenCalledWith({ vehicleId: 'v2' });
  });

  it('shows an error with a retry when the data cannot be read', async () => {
    mockDb = { ...mockDb, all: async () => Promise.reject(new Error('boom')) } as SqlDatabase;
    await render(<HealthScreen />);
    await settle();
    expect(screen.getByText('Could not load')).toBeTruthy();
  });

  it('links to maintenance and, when there is something to chart, trends', async () => {
    await session('s1', day(3, 1), 90);
    await session('s2', day(3, 8), 91);
    await render(<HealthScreen />);
    await settle();
    await fireEvent.press(screen.getByText('Maintenance records'));
    expect(mockNavigate).toHaveBeenCalledWith('Maintenance', { vehicleId: 'v1' });
    await fireEvent.press(screen.getByText('View trends'));
    expect(mockNavigate).toHaveBeenCalledWith('Trends', { vehicleId: 'v1' });
  });
});

describe('TrendsScreen', () => {
  it('explains when there is nothing to chart yet', async () => {
    await session('s1', day(3, 1), 90);
    await render(<TrendsScreen />);
    await settle();
    expect(screen.getByText('No trends yet')).toBeTruthy();
  });

  it('shows the chart with a spoken summary, the plain sentence and each session', async () => {
    for (const [i, avg] of [90, 91, 90, 92, 106].entries()) await session(`s${i}`, day(3, i + 1), avg);
    await render(<TrendsScreen />);
    await settle();
    const chart = screen.getByRole('image');
    expect(chart.props.accessibilityLabel).toMatch(/Coolant temperature, average per session, 5 sessions/);
    expect(screen.getByText(/latest session average .* is higher than earlier sessions/)).toBeTruthy();
    expect(screen.getAllByText(/readings$/)).toHaveLength(5);
    expect(screen.getByText(/does not mean|only means different from your own earlier sessions/)).toBeTruthy();
  });

  it('says not enough sessions to compare when there are fewer than four', async () => {
    await session('s1', day(3, 1), 90);
    await session('s2', day(3, 2), 120);
    await render(<TrendsScreen />);
    await settle();
    expect(screen.getByText(/At least 4 are needed before Motryx compares them/)).toBeTruthy();
  });
});

describe('MaintenanceScreen', () => {
  it('invites the first record when empty', async () => {
    await render(<MaintenanceScreen />);
    await settle();
    expect(screen.getByText('No maintenance records yet')).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('Add maintenance record'));
    expect(mockNavigate).toHaveBeenCalledWith('MaintenanceForm', { vehicleId: 'v1' });
  });

  it('lists reminders by the person\'s own dates and the records, and opens one to edit', async () => {
    await saveMaintenance(mockDb, oil);
    await saveMaintenance(mockDb, { ...oil, id: 'm2', kind: 'tyres', title: 'Tyres', doneOn: '2026-01-20', odometerKm: null, nextDueOn: null, nextDueKm: 100000 });
    await render(<MaintenanceScreen />);
    await settle();
    expect(screen.getByText('Overdue')).toBeTruthy();
    expect(screen.getByText('was due 2026-02-10')).toBeTruthy();
    expect(screen.getByText(/Last odometer you entered: 80000 km on 2026-01-10/)).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('Edit Oil change, 2026-01-10'));
    expect(mockNavigate).toHaveBeenCalledWith('MaintenanceForm', { vehicleId: 'v1', recordId: 'm1' });
  });

  it('shows distance in miles for imperial', async () => {
    usePreferencesStore.setState({ prefs: { ...DEFAULT_PREFERENCES, unitSystem: 'imperial' } });
    await saveMaintenance(mockDb, oil);
    await render(<MaintenanceScreen />);
    await settle();
    expect(screen.getAllByText(/49710 mi/).length).toBeGreaterThan(0);
  });
});

describe('MaintenanceFormScreen', () => {
  const open = async (params: Record<string, unknown> = { vehicleId: 'v1' }) => {
    mockParams = params;
    await act(async () => useHealthStore.getState().load('v1'));
    await render(<MaintenanceFormScreen />);
  };

  it('saves a new record, taking the type as the name until one is typed', async () => {
    await open();
    await fireEvent.press(screen.getByText('Brakes'));
    expect(screen.getByLabelText('Name').props.value).toBe('Brakes');
    await fireEvent.changeText(screen.getByLabelText('Date done (YYYY-MM-DD)'), '2026-03-01');
    await fireEvent.changeText(screen.getByLabelText('Odometer (km), optional'), '85000');
    await fireEvent.press(screen.getByText('Save record'));
    await settle();
    expect(mockGoBack).toHaveBeenCalled();
    expect(useHealthStore.getState().records[0]).toMatchObject({ kind: 'brakes', title: 'Brakes', odometerKm: 85000, nextDueOn: null });
  });

  it('stops at a bad date, a future date and a junk number, and says which', async () => {
    await open();
    await fireEvent.changeText(screen.getByLabelText('Date done (YYYY-MM-DD)'), '2026-02-31');
    await fireEvent.changeText(screen.getByLabelText('Odometer (km), optional'), 'lots');
    await fireEvent.press(screen.getByText('Save record'));
    expect(screen.getByText(/Use a real date as YYYY-MM-DD, like/)).toBeTruthy();
    expect(screen.getByText('Enter a plain number, like 85000.')).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText('Date done (YYYY-MM-DD)'), '2090-01-01');
    await fireEvent.press(screen.getByText('Save record'));
    expect(screen.getByText(/cannot be in the future/)).toBeTruthy();
    expect(mockGoBack).not.toHaveBeenCalled();
    expect(useHealthStore.getState().records).toEqual([]);
  });

  it('takes distances in miles and stores kilometres', async () => {
    usePreferencesStore.setState({ prefs: { ...DEFAULT_PREFERENCES, unitSystem: 'imperial' } });
    await open();
    await fireEvent.changeText(screen.getByLabelText('Date done (YYYY-MM-DD)'), '2026-03-01');
    await fireEvent.changeText(screen.getByLabelText('Odometer (mi), optional'), '50000');
    await fireEvent.changeText(screen.getByLabelText('Next due at (mi)'), '55000');
    await fireEvent.press(screen.getByText('Save record'));
    await settle();
    const [r] = useHealthStore.getState().records;
    expect(r?.odometerKm).toBeCloseTo(80467.2, 1);
    expect(r?.nextDueKm).toBeCloseTo(88513.92, 1);
  });

  it('edits an existing record, showing what was saved', async () => {
    await saveMaintenance(mockDb, oil);
    await open({ vehicleId: 'v1', recordId: 'm1' });
    expect(screen.getByLabelText('Name').props.value).toBe('Oil change');
    expect(screen.getByLabelText('Odometer (km), optional').props.value).toBe('80000');
    await fireEvent.changeText(screen.getByLabelText('Notes, optional'), 'Changed filter too');
    await fireEvent.press(screen.getByText('Save changes'));
    await settle();
    expect(useHealthStore.getState().records[0]).toMatchObject({ id: 'm1', notes: 'Changed filter too', createdAt: 1 });
  });

  it('asks before deleting, then deletes', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    await saveMaintenance(mockDb, oil);
    await open({ vehicleId: 'v1', recordId: 'm1' });
    await fireEvent.press(screen.getByText('Delete record'));
    expect(useHealthStore.getState().records).toHaveLength(1);
    await act(async () => alert.mock.calls[0]![2]!.find((b) => b.text === 'Delete')!.onPress!());
    expect(useHealthStore.getState().records).toEqual([]);
    expect(mockGoBack).toHaveBeenCalled();
  });

  it('says so when the record is gone', async () => {
    await open({ vehicleId: 'v1', recordId: 'missing' });
    expect(screen.getByText('Record not found')).toBeTruthy();
  });
});

it.each([[TrendsScreen, 'Could not load trends'], [MaintenanceScreen, 'Could not load maintenance']] as const)('offers retry for failed health subpage reads', async (Component, title) => {
 const good = mockDb;
 mockDb = { ...good, all: async () => { throw new Error('disk unavailable'); } } as SqlDatabase;
 await render(<Component />);
 await settle();
 expect(screen.getByText(title)).toBeTruthy();
 mockDb = good;
 await fireEvent.press(screen.getByLabelText('Try again'));
 await settle();
 expect(screen.queryByText(title)).toBeNull();
});

it('preserves exact stored distances when only notes are edited in imperial units', async () => {
 usePreferencesStore.setState({ prefs: { ...DEFAULT_PREFERENCES, unitSystem: 'imperial' } });
 await saveMaintenance(mockDb, { ...oil, odometerKm: 80000.25, nextDueKm: 90000.75 });
 await useHealthStore.getState().load('v1');
 mockParams = { vehicleId: 'v1', recordId: 'm1' };
 await render(<MaintenanceFormScreen />);
 await fireEvent.changeText(screen.getByLabelText('Notes, optional'), 'Only changed notes');
 await fireEvent.press(screen.getByText('Save changes'));
 await settle();
 expect(useHealthStore.getState().records[0]).toMatchObject({ odometerKm: 80000.25, nextDueKm: 90000.75 });
});
