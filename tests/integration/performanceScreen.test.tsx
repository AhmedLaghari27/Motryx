import { AppState } from 'react-native';
import { emptyMeasurement } from '@/core/performance/measurement';
/* eslint-disable @typescript-eslint/no-require-imports -- jest.mock factories must use require */
import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { GpsTracker } from '@/core/gps/GpsTracker';
import { BUILT_IN_TESTS, getTest } from '@/core/performance/tests';
import { PerformanceBody } from '@/features/performance/PerformanceScreen';
import { useGpsStore } from '@/state/gps.store';
import { usePerformanceStore } from '@/state/performance.store';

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
  kvStorage: {
    getItem: async () => null,
    setItem: async () => undefined,
    removeItem: async () => undefined,
  },
}));
jest.mock('@/core/gps/expoLocationSource', () => ({ ExpoLocationSource: class {} }));
jest.mock('expo-keep-awake', () => ({
  activateKeepAwakeAsync: jest.fn(async () => undefined),
  deactivateKeepAwake: jest.fn(async () => undefined),
}));
jest.mock('expo-haptics', () => ({
  impactAsync: jest.fn(async () => undefined),
  notificationAsync: jest.fn(async () => undefined),
  ImpactFeedbackStyle: { Light: 'light' },
  NotificationFeedbackType: { Warning: 'warning', Success: 'success' },
}));
jest.mock('@react-navigation/native', () => {
  const React = require('react');
  return {
    useFocusEffect: (effect: () => void | (() => void)) => React.useEffect(effect, [effect]),
  };
});
jest.mock('@/theme/ThemeProvider', () => {
  const { colorsByMode } = jest.requireActual('@/theme/tokens');
  return { useTheme: () => ({ mode: 'night', colors: colorsByMode.night }) };
});

const start = jest.fn(async () => undefined);
const stop = jest.fn();
const tracker = new GpsTracker();
let t = Date.now();

/** A new GPS fix reaches the app, standing still by default. */
async function fix(speedMps = 0, accuracyM = 3) {
  t += 1000;
  tracker.push({ t, lat: 10, lon: 20, speedMps, accuracyM }, Date.now());
  await act(async () =>
    useGpsStore.setState({ status: 'running', snapshot: tracker.snapshot(Date.now()) }),
  );
}

beforeEach(() => {
  jest.clearAllMocks();
  tracker.clear();
  usePerformanceStore.setState({ run: { phase: 'idle' } });
  useGpsStore.setState({
    status: 'running',
    problem: null,
    start,
    stop,
    snapshot: tracker.snapshot(Date.now()),
  });
});

const STANDING = getTest('0-100kmh')!;

describe('PerformanceBody', () => {
  it('shows the closed-course warning and every test, grouped', async () => {
    await render(<PerformanceBody />);
    expect(screen.getByText('Closed course only')).toBeTruthy();
    expect(screen.getByText(/closed course where it’s legal/)).toBeTruthy();
    for (const { test } of BUILT_IN_TESTS) expect(screen.getByText(test.label)).toBeTruthy();
    for (const group of ['Acceleration', 'Rolling', 'Distance', 'Braking'])
      expect(screen.getByText(group)).toBeTruthy();
  });

  it('starts GPS when opened and stops it, and any run, when left', async () => {
    const view = await render(<PerformanceBody />);
    expect(start).toHaveBeenCalledWith('performance-screen');
    await fireEvent.press(screen.getByLabelText('Choose 0–100 km/h'));
    expect(usePerformanceStore.getState().run.phase).toBe('ready');
    await view.unmount();
    expect(stop).toHaveBeenCalledWith('performance-screen');
    expect(usePerformanceStore.getState().run.phase).toBe('idle');
  });

  it('will not arm until confirmed, stopped and GPS is good, and a tap never arms', async () => {
    await fix();
    await render(<PerformanceBody />);
    await fireEvent.press(screen.getByLabelText('Choose 0–100 km/h'));
    expect(screen.getByText('Hold to arm (not ready)')).toBeTruthy();
    expect(screen.getByText(/Waiting for a steady stop/)).toBeTruthy();

    await fireEvent(screen.getByLabelText('Hold to arm'), 'longPress'); // disabled: nothing happens
    expect(usePerformanceStore.getState().run.phase).toBe('ready');

    await fireEvent(screen.getByLabelText('Confirm closed course'), 'valueChange', true);
    await fix();
    await fix();
    expect(screen.queryByText('Hold to arm (not ready)')).toBeNull();
    expect(screen.getByText('Hold for 2 seconds to arm')).toBeTruthy();

    await fireEvent.press(screen.getByLabelText('Hold to arm')); // a tap does nothing
    expect(usePerformanceStore.getState().run.phase).toBe('ready');
  });

  it('counts down after a hold and can be cancelled in one tap', async () => {
    await fix();
    await render(<PerformanceBody />);
    await fireEvent.press(screen.getByLabelText('Choose 0–100 km/h'));
    await fireEvent(screen.getByLabelText('Confirm closed course'), 'valueChange', true);
    await fix();
    await fix();
    await fireEvent(screen.getByLabelText('Hold to arm'), 'longPress');
    expect(screen.getByLabelText('Starting in 3')).toBeTruthy();
    expect(screen.getByText('3')).toBeTruthy();

    await fireEvent.press(screen.getByLabelText('Cancel'));
    expect(screen.getByText('Run cancelled')).toBeTruthy();
    expect(screen.getByText('You cancelled the run.')).toBeTruthy();
    await fireEvent.press(screen.getByText('Back to tests'));
    expect(screen.getByText('Closed course only')).toBeTruthy();
    expect(screen.getByText('0–100 km/h')).toBeTruthy();
  });

  it('explains a cancelled countdown caused by GPS, and offers to try again', async () => {
    await fix();
    await render(<PerformanceBody />);
    await fireEvent.press(screen.getByLabelText('Choose 0–100 km/h'));
    await fireEvent(screen.getByLabelText('Confirm closed course'), 'valueChange', true);
    await fix();
    await fix();
    await fireEvent(screen.getByLabelText('Hold to arm'), 'longPress');
    await fix(5); // the car moved
    expect(screen.getByText('Run cancelled')).toBeTruthy();
    expect(screen.getByText(/the car moved before the start/)).toBeTruthy();
    await fireEvent.press(screen.getByText('Try 0–100 km/h again'));
    expect(usePerformanceStore.getState().run).toMatchObject({ phase: 'ready', safetyAck: false });
  });

  it('shows run instruments and stops with one tap', async () => {
    await render(<PerformanceBody />);
    await act(async () =>
      usePerformanceStore.setState({
        run: { phase: 'measuring', test: STANDING, goAt: Date.now() },
      }),
    );
    expect(screen.getByText('Waiting for start')).toBeTruthy();
    expect(screen.getByText('Elapsed time')).toBeTruthy();
    expect(screen.getByText('Distance')).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('Stop'));
    expect(screen.getByText('Run cancelled')).toBeTruthy();
  });

  it('marks a run invalid, not cancelled, with its reason', async () => {
    await render(<PerformanceBody />);
    await act(async () =>
      usePerformanceStore.setState({
        run: { phase: 'invalid', test: STANDING, reason: 'signal-lost' },
      }),
    );
    expect(screen.getByText('Run invalid')).toBeTruthy();
    expect(screen.getByText('The run is invalid: the GPS signal was lost.')).toBeTruthy();
  });

  it('adds extra braking safety text', async () => {
    await render(<PerformanceBody />);
    await fireEvent.press(screen.getByLabelText('Choose 100–0 km/h braking'));
    expect(screen.getByText('Extra care')).toBeTruthy();
    expect(screen.getByText(/Braking tests are hard on the car/)).toBeTruthy();
  });

  it('asks for the confirmation again for each new selection', async () => {
    await render(<PerformanceBody />);
    await fireEvent.press(screen.getByLabelText('Choose 0–100 km/h'));
    await fireEvent(screen.getByLabelText('Confirm closed course'), 'valueChange', true);
    await fireEvent.press(screen.getByText('Back to tests'));
    await fireEvent.press(screen.getByLabelText('Choose 0–60 mph'));
    expect(screen.getByLabelText('Confirm closed course').props.value).toBe(false);
  });
});

it('invalidates a measuring run when the app backgrounds', async () => {
  const listener = jest
    .spyOn(AppState, 'addEventListener')
    .mockImplementation(() => ({ remove: jest.fn() }));
  const view = await render(<PerformanceBody />);
  await act(async () =>
    usePerformanceStore.setState({ run: { phase: 'measuring', test: STANDING, goAt: Date.now() } }),
  );
  const callback = listener.mock.calls.find(([event]) => event === 'change')![1];
  await act(async () => callback('background'));
  expect(screen.getByText('Run invalid')).toBeTruthy();
  expect(screen.getByText(/app was interrupted/)).toBeTruthy();
  await view.unmount();
  listener.mockClear();
});

it('shows a finished result with no Stop control and returns to selection', async () => {
  await render(<PerformanceBody />);
  await act(async () =>
    usePerformanceStore.setState({
      run: {
        phase: 'completed',
        test: STANDING,
        measurement: {
          ...emptyMeasurement(),
          startedAt: 1000,
          elapsedMs: 8530,
          speedKmh: 100,
          distanceM: 111,
          finished: true,
        },
      },
    }),
  );
  expect(screen.getByText('Finished')).toBeTruthy();
  expect(screen.getByLabelText('Elapsed time 8.5 seconds')).toBeTruthy();
  expect(screen.queryByLabelText('Stop')).toBeNull();
  await fireEvent.press(screen.getByText('Back to tests'));
  expect(screen.getByText('Closed course only')).toBeTruthy();
});
