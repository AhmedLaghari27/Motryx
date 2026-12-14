/* eslint-disable @typescript-eslint/no-require-imports -- jest.mock factories must use require */
import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { GpsBody } from '@/features/gps/GpsScreen';
import { GpsTracker } from '@/core/gps/GpsTracker';
import { useGpsStore } from '@/state/gps.store';
import { usePreferencesStore } from '@/state/preferences.store';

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
jest.mock('@/data/kvStorage', () => ({
  kvStorage: { getItem: async () => null, setItem: async () => undefined, removeItem: async () => undefined },
}));
jest.mock('@/core/gps/expoLocationSource', () => ({ ExpoLocationSource: class {} }));
jest.mock('expo-keep-awake', () => ({
  activateKeepAwakeAsync: jest.fn(async () => undefined),
  deactivateKeepAwake: jest.fn(async () => undefined),
}));
jest.mock('@react-navigation/native', () => {
  const React = require('react');
  return {
    useFocusEffect: (effect: () => void | (() => void)) => React.useEffect(effect, [effect]),
    useNavigation: () => ({ navigate: mockNavigate }),
  };
});
jest.mock('@/core/permissions/service', () => ({ openAppSettings: jest.fn() }));
jest.mock('@/features/permissions/PermissionGate', () => ({ PermissionGate: ({ children }: { children: unknown }) => children }));
jest.mock('@/theme/ThemeProvider', () => {
  const { colorsByMode } = jest.requireActual('@/theme/tokens');
  return { useTheme: () => ({ mode: 'night', colors: colorsByMode.night }) };
});

const mockNavigate = jest.fn();
const T0 = Date.now();
const start = jest.fn(async () => undefined);
const stop = jest.fn();
const resetTrip = jest.fn();

function show(over: { fixes?: { speedMps: number; accuracyM?: number }[]; ageMs?: number; status?: 'running' | 'error' | 'starting'; problem?: 'PERMISSION' | 'SERVICES_OFF' | 'UNAVAILABLE' | null } = {}) {
  const tracker = new GpsTracker();
  (over.fixes ?? []).forEach((f, i) =>
    tracker.push({ t: T0 + i * 1000, lat: 10 + i * 0.0001, lon: 20, speedMps: f.speedMps, accuracyM: f.accuracyM ?? 3 }, T0 + i * 1000),
  );
  const last = T0 + Math.max(0, (over.fixes?.length ?? 1) - 1) * 1000;
  useGpsStore.setState({
    status: over.status ?? 'running',
    problem: over.problem ?? null,
    snapshot: tracker.snapshot(last + (over.ageMs ?? 0)),
    start,
    stop,
    resetTrip,
  });
}

beforeEach(() => {
  jest.clearAllMocks();
  usePreferencesStore.setState({ prefs: { ...usePreferencesStore.getState().prefs, unitSystem: 'metric' } });
});

/** The big speed block, by its spoken label. The trip card can show the same number, so text alone is ambiguous. */
const speedLabel = (): string => screen.getByLabelText(/^GPS speed/).props.accessibilityLabel;

describe('GpsBody', () => {
  it('starts tracking when shown and stops when left', async () => {
    show();
    const view = await render(<GpsBody />);
    expect(start).toHaveBeenCalled();
    await view.unmount();
    expect(stop).toHaveBeenCalled();
  });

  it('shows a live speed with its unit, status and quality', async () => {
    show({ fixes: [{ speedMps: 10 }, { speedMps: 25 }] });
    await render(<GpsBody />);
    expect(speedLabel()).toBe('GPS speed, 90 km/h, Live');
    expect(screen.getByText('Live')).toBeTruthy();
    expect(screen.getByText('Good')).toBeTruthy();
    expect(screen.getByText('Accuracy is good.')).toBeTruthy();
  });

  it('converts to miles per hour', async () => {
    usePreferencesStore.setState({ prefs: { ...usePreferencesStore.getState().prefs, unitSystem: 'imperial' } });
    show({ fixes: [{ speedMps: 26.8224 }] }); // 60 mph
    await render(<GpsBody />);
    expect(speedLabel()).toBe('GPS speed, 60 mph, Live');
  });

  it('marks an old fix as stale and never shows it as live', async () => {
    show({ fixes: [{ speedMps: 10 }], ageMs: 4000 });
    await render(<GpsBody />);
    expect(screen.getByText('Stale')).toBeTruthy();
    expect(screen.queryByText('Live')).toBeNull();
    expect(screen.getByText('Poor')).toBeTruthy();
  });

  it('shows no number once the signal is lost', async () => {
    show({ fixes: [{ speedMps: 10 }], ageMs: 20_000 });
    await render(<GpsBody />);
    expect(screen.getByText('!')).toBeTruthy();
    expect(screen.getByText('No GPS signal')).toBeTruthy();
    expect(screen.getByText('No signal')).toBeTruthy();
    expect(speedLabel()).not.toMatch(/36/);
    expect(speedLabel()).toMatch(/Error/);
  });

  it('explains the wait before the first fix, without a zero', async () => {
    show({ fixes: [] });
    await render(<GpsBody />);
    expect(screen.getByText(/Waiting for a GPS fix/)).toBeTruthy();
    expect(screen.queryByText('0')).toBeNull();
  });

  it('opens the performance tests', async () => {
    show({ fixes: [{ speedMps: 10 }] });
    await render(<GpsBody />);
    await fireEvent.press(screen.getByText('Performance tests'));
    expect(mockNavigate).toHaveBeenCalledWith('Performance');
  });

  it('resets the trip', async () => {
    show({ fixes: [{ speedMps: 10 }] });
    await render(<GpsBody />);
    await fireEvent.press(screen.getByText('Reset trip'));
    expect(resetTrip).toHaveBeenCalled();
  });

  it('explains each way GPS can fail and offers the right action', async () => {
    show({ status: 'error', problem: 'SERVICES_OFF' });
    const view = await render(<GpsBody />);
    expect(screen.getByText('Location is turned off')).toBeTruthy();
    await fireEvent.press(screen.getByText('Try again'));
    expect(start).toHaveBeenCalledTimes(2); // once on focus, once on retry
    await view.unmount();

    const { openAppSettings } = require('@/core/permissions/service');
    show({ status: 'error', problem: 'PERMISSION' });
    await render(<GpsBody />);
    expect(screen.getByText('Location is not allowed')).toBeTruthy();
    await act(async () => fireEvent.press(screen.getByText('Open settings')));
    expect(openAppSettings).toHaveBeenCalled();
  });
});
