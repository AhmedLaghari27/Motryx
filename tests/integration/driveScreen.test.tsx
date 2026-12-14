/* eslint-disable @typescript-eslint/no-require-imports -- Jest factories */
import React from 'react';
import { AppState } from 'react-native';
import { render, screen, fireEvent, act } from '@testing-library/react-native';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { DriveScreen, Instrument } from '@/features/drive/DriveScreen';
import { CockpitScreen } from '@/features/cockpit/CockpitScreen';
import { poller, telemetry } from '@/core/telemetry/instances';
import { useConnectionStore } from '@/state/connection.store';
import { useDiscoveryStore } from '@/state/discovery.store';
import { useGpsStore } from '@/state/gps.store';
import { usePreferencesStore } from '@/state/preferences.store';
import { setCockpit } from '../helpers/dashboard';
let mockFocused = true;
let mockPermission = true;
jest.mock('@/data/kvStorage', () => ({
  kvStorage: {
    getItem: async () => null,
    setItem: async () => undefined,
    removeItem: async () => undefined,
  },
}));
// The animation library needs native code, so components get still stand-ins.
jest.mock('react-native-reanimated', () => {
  const { View } = require('react-native');
  return {
    __esModule: true,
    default: { View, createAnimatedComponent: (c: unknown) => c },
    useReducedMotion: () => true,
    useSharedValue: (value: unknown) => ({ value, get: () => value, set: () => undefined }),
    useAnimatedStyle: () => ({}),
    useAnimatedProps: () => ({}),
    cancelAnimation: () => undefined,
    withTiming: (v: unknown) => v,
    withRepeat: (v: unknown) => v,
    withSequence: (v: unknown) => v,
    Easing: {
      inOut: () => undefined,
      out: () => undefined,
      ease: undefined,
      quad: undefined,
      cubic: undefined,
    },
  };
});
jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ navigate: jest.fn() }),
  useFocusEffect: (effect: () => void | (() => void)) => {
    const React = require('react');
    // eslint-disable-next-line react-hooks/exhaustive-deps -- test rerenders explicitly drive focus
    React.useEffect(() => (mockFocused ? effect() : undefined), [effect, mockFocused]);
  },
}));
jest.mock('@/theme/ThemeProvider', () => {
  const { colorsByMode } = jest.requireActual('@/theme/tokens');
  return { useTheme: () => ({ mode: 'night', colors: colorsByMode.night }) };
});

jest.mock('expo-keep-awake', () => ({
  activateKeepAwakeAsync: jest.fn(async () => undefined),
  deactivateKeepAwake: jest.fn(async () => undefined),
}));
jest.mock('@/features/permissions/PermissionGate', () => ({
  PermissionGate: ({ children }: { children: React.ReactNode }) =>
    mockPermission ? children : null,
}));
const start = jest.fn(async () => undefined),
  stop = jest.fn();
const exit = jest.fn();
beforeEach(() => {
  jest.clearAllMocks();
  mockFocused = true;
  mockPermission = true;
  AppState.currentState = 'active';
  jest.spyOn(AppState, 'addEventListener').mockImplementation(() => ({ remove: jest.fn() }));
  telemetry.clear();
  poller.setSupported([0x0c, 0x0d, 0x05, 0x2f, 0x11]);
  useConnectionStore.setState({ state: 'connected', target: null });
  useDiscoveryStore.setState({
    capabilities: {
      discoveredAt: 1,
      supportedPids: [0x0c, 0x0d, 0x05, 0x2f, 0x11],
      highestRangeBase: 0x40,
      complete: true,
    },
  });
  useGpsStore.setState({ start, stop, status: 'idle', problem: null });
  usePreferencesStore.setState({
    prefs: { ...usePreferencesStore.getState().prefs, unitSystem: 'metric' },
  });
});
it('polls just Drive sensors and releases them and keep-awake on exit', async () => {
  const ui = await render(<DriveScreen onExit={exit} />);
  expect([...poller.getActive().keys()].sort((a, b) => a - b)).toEqual([5, 12, 13, 47]);
  expect(activateKeepAwakeAsync).toHaveBeenCalled();
  expect(start).not.toHaveBeenCalled();
  await ui.unmount();
  expect(poller.getActive().size).toBe(0);
  expect(deactivateKeepAwake).toHaveBeenCalled();
});
it('changes speed source explicitly and releases GPS and polling on tab blur', async () => {
  const ui = await render(<DriveScreen onExit={exit} />);
  await fireEvent.press(screen.getByText('GPS'));
  expect(start).toHaveBeenCalledWith('drive');
  expect(poller.getActive().has(0x0d)).toBe(false);
  expect(screen.getByText(/Unknown · Waiting for GPS access/)).toBeTruthy();
  mockFocused = false;
  await ui.rerender(<DriveScreen onExit={exit} />);
  expect(stop).toHaveBeenCalledWith('drive');
  expect(poller.getActive().size).toBe(0);
  await ui.unmount();
});
it('displays a live value, stale age, correct source, then glance mode without needles', async () => {
  telemetry.set({
    sensorId: 'engine.rpm',
    value: 3210,
    unit: 'rpm',
    status: 'live',
    source: 'OBD-II Mode 01',
    timestamp: Date.now(),
  });
  const ui = await render(<DriveScreen onExit={exit} />);
  expect(screen.getByTestId('needle-engine.rpm')).toBeTruthy();
  expect(
    screen.getByLabelText(/Engine speed, 3,?210, revolutions per minute, live, from the vehicle/),
  ).toBeTruthy();
  await act(async () =>
    telemetry.set({
      ...telemetry.get('engine.rpm')!,
      status: 'stale',
      timestamp: Date.now() - 5500,
    }),
  );
  expect(screen.getByText(/Stale · 5 s ago/)).toBeTruthy();
  await fireEvent.press(screen.getByText('Glance mode'));
  expect(screen.queryByTestId('needle-engine.rpm')).toBeNull();
  expect(screen.getByText(/3,?210/)).toBeTruthy();
  await ui.unmount();
});
it('converts speed including missing units without mutating telemetry', async () => {
  usePreferencesStore.setState({
    prefs: { ...usePreferencesStore.getState().prefs, unitSystem: 'imperial' },
  });
  const reading = {
    sensorId: 'vehicle.speed',
    value: null,
    status: 'unsupported' as const,
    unit: 'km/h',
    source: 'OBD',
    timestamp: null,
  };
  const ui = await render(
    <Instrument label="Speed" reading={reading} now={1000} range={{ min: 0, max: 240 }} />,
  );
  expect(screen.getByText('mph')).toBeTruthy();
  expect(reading.unit).toBe('km/h');
  expect(screen.queryByTestId('needle-vehicle.speed')).toBeNull();
  await ui.rerender(
    <Instrument
      label="Speed"
      reading={{ ...reading, status: 'live', value: 96.56064, timestamp: 1000 }}
      now={1000}
      range={{ min: 0, max: 240 }}
    />,
  );
  expect(screen.getByText('60')).toBeTruthy();
});
it('opens Drive from Cockpit and returns without overlapping polling owners', async () => {
  setCockpit(['throttle.position']);
  const ui = await render(<CockpitScreen />);
  expect(poller.getActive().has(0x11)).toBe(true);
  await fireEvent.press(screen.getByText('Open Drive'));
  expect(screen.getByText('Drive')).toBeTruthy();
  expect(poller.getActive().has(0x11)).toBe(false);
  await fireEvent.press(screen.getByText('Cockpit'));
  expect(screen.getByText('Open Drive')).toBeTruthy();
  expect(poller.getActive().has(0x11)).toBe(true);
  await ui.unmount();
});

it('does not start GPS or draw a GPS needle without permission', async () => {
  mockPermission = false;
  const ui = await render(<DriveScreen onExit={exit} />);
  await fireEvent.press(screen.getByText('GPS'));
  expect(start).not.toHaveBeenCalled();
  expect(screen.queryByTestId('needle-gps.speed')).toBeNull();
  expect(screen.getByText(/Waiting for GPS access/)).toBeTruthy();
  await ui.unmount();
});
it('releases resources when backgrounded and resumes them only on returning', async () => {
  const subscription = jest.spyOn(AppState, 'addEventListener');
  const ui = await render(<DriveScreen onExit={exit} />);
  await fireEvent.press(screen.getByText('GPS'));
  const changes = subscription.mock.calls.filter(([name]) => name === 'change').map(([, fn]) => fn);
  await act(async () => {
    changes.forEach((fn) => fn('background'));
  });
  expect(poller.getActive().size).toBe(0);
  expect(stop).toHaveBeenCalledWith('drive');
  expect(deactivateKeepAwake).toHaveBeenCalled();
  await act(async () => {
    changes.forEach((fn) => fn('active'));
  });
  expect(poller.getActive().has(0x0c)).toBe(true);
  await ui.unmount();
  subscription.mockClear();
});
it('releases a keep-awake request that finishes after Drive has closed', async () => {
  let finish!: () => void;
  jest.mocked(activateKeepAwakeAsync).mockImplementationOnce(
    () =>
      new Promise<void>((resolve) => {
        finish = resolve;
      }),
  );
  const ui = await render(<DriveScreen onExit={exit} />);
  const tag = jest.mocked(activateKeepAwakeAsync).mock.calls[0]![0];
  await ui.unmount();
  jest.mocked(deactivateKeepAwake).mockClear();
  await act(async () => finish());
  expect(deactivateKeepAwake).toHaveBeenCalledWith(tag);
});
it('reflows the dials on rotation and validates the typed RPM scale', async () => {
  const dimensions = jest
    .spyOn(require('react-native'), 'useWindowDimensions')
    .mockReturnValue({ width: 844, height: 390, scale: 3, fontScale: 1 });
  const ui = await render(<DriveScreen onExit={exit} />);
  expect(screen.getByTestId('drive-landscape')).toBeTruthy();
  dimensions.mockReturnValue({ width: 390, height: 844, scale: 3, fontScale: 1.6 });
  await ui.rerender(<DriveScreen onExit={exit} />);
  expect(screen.getByTestId('drive-portrait')).toBeTruthy();
  await fireEvent.press(screen.getByText('Dial setup'));
  await fireEvent.changeText(screen.getByLabelText('RPM maximum'), '5000');
  await fireEvent.press(screen.getByText('Apply scale'));
  expect(screen.getByText(/Enter a maximum/)).toBeTruthy();
  await fireEvent.changeText(screen.getByLabelText('Red band starts at RPM'), '4500');
  await fireEvent.press(screen.getByText('Apply scale'));
  expect(screen.getByText(/RPM reference band: 4.5–5.0/)).toBeTruthy();
  await ui.unmount();
  dimensions.mockRestore();
});

it.each(['unknown', 'unsupported', 'error'] as const)(
  'shows an empty Drive dial for %s, with unit, source and freshness',
  async (status) => {
    telemetry.set({
      sensorId: 'engine.rpm',
      value: 2400,
      unit: 'rpm',
      status,
      source: 'OBD-II Mode 01',
      timestamp: null,
    });
    const ui = await render(<DriveScreen />);
    expect(screen.queryByTestId('needle-engine.rpm')).toBeNull();
    expect(
      screen.getByLabelText(
        new RegExp(
          `Engine speed, no reading, revolutions per minute, ${status}, from the vehicle.*freshness unknown`,
        ),
      ),
    ).toBeTruthy();
    await ui.unmount();
  },
);
it('retains the last reading as stale and stops polling after Bluetooth disconnects', async () => {
  telemetry.set({
    sensorId: 'engine.rpm',
    value: 2400,
    unit: 'rpm',
    status: 'live',
    source: 'OBD',
    timestamp: Date.now(),
  });
  const ui = await render(<DriveScreen />);
  await act(async () => useConnectionStore.setState({ state: 'disconnected' }));
  expect(screen.getByLabelText(/Engine speed, 2400, revolutions per minute, stale/)).toBeTruthy();
  expect(screen.getByTestId('needle-engine.rpm')).toBeTruthy();
  expect(screen.getByText('Disconnected')).toBeTruthy();
  expect(poller.getActive().size).toBe(0);
  await ui.unmount();
});
it.each(['metric', 'imperial'] as const)('shows real speed in %s units', async (unitSystem) => {
  usePreferencesStore.setState({ prefs: { ...usePreferencesStore.getState().prefs, unitSystem } });
  telemetry.set({
    sensorId: 'vehicle.speed',
    value: 96.56064,
    unit: 'km/h',
    status: 'live',
    source: 'OBD',
    timestamp: Date.now(),
  });
  const ui = await render(<DriveScreen />);
  expect(
    screen.getByLabelText(
      unitSystem === 'metric'
        ? /Speed, 97, kilometres per hour, live/
        : /Speed, 60, miles per hour, live/,
    ),
  ).toBeTruthy();
  await ui.unmount();
});
