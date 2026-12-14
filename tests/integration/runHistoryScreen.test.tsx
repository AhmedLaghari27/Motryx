/* eslint-disable @typescript-eslint/no-require-imports -- Jest mock factories */
import React from 'react';
import { Share } from 'react-native';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { RunHistory } from '@/features/performance/RunHistory';
import { RunResults } from '@/features/performance/RunResults';
import { useRunHistoryStore } from '@/state/runHistory.store';
import { useVehicleStore } from '@/state/vehicle.store';
import { result } from '../helpers/runResult';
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

const load = jest.fn(async () => undefined);
beforeEach(() => {
  jest.clearAllMocks();
  useRunHistoryStore.setState({
    runs: [
      result(),
      result({ id: 'r2', vehicleId: 'v2', vehicleName: 'Other car', elapsedMs: 9000 }),
    ],
    pending: 0,
    busy: false,
    error: null,
    load,
  });
  useVehicleStore.setState({ activeId: 'v1' });
});
it('loads history, filters vehicles and opens a result', async () => {
  await render(<RunHistory onBack={jest.fn()} />);
  expect(load).toHaveBeenCalled();
  expect(screen.getAllByText('View result')).toHaveLength(2);
  await fireEvent.press(screen.getByText('Showing all vehicles'));
  expect(screen.getAllByText('View result')).toHaveLength(1);
  await fireEvent.press(screen.getByText('View result'));
  expect(screen.getByText('Run completed')).toBeTruthy();
  expect(screen.getByText('8.5 s')).toBeTruthy();
  expect(screen.getByText('Personal best · this vehicle and test')).toBeTruthy();
});
it('shows quality differences but refuses a ranked comparison for different vehicles', async () => {
  await render(<RunHistory onBack={jest.fn()} />);
  await fireEvent.press(screen.getAllByText('Select for comparison')[0]!);
  await fireEvent.press(screen.getByText('Select for comparison'));
  await fireEvent.press(screen.getByText('Compare selected (2/2)'));
  expect(screen.getByText(/Not directly comparable/)).toBeTruthy();
  expect(screen.queryByText(/Run B minus A/)).toBeNull();
});
it('shows the time difference for comparable runs', async () => {
  useRunHistoryStore.setState({ runs: [result(), result({ id: 'r2', elapsedMs: 9000 })] });
  await render(<RunHistory onBack={jest.fn()} />);
  await fireEvent.press(screen.getAllByText('Select for comparison')[0]!);
  await fireEvent.press(screen.getByText('Select for comparison'));
  await fireEvent.press(screen.getByText('Compare selected (2/2)'));
  expect(screen.getByText(/Run B minus A: 0.5 s/)).toBeTruthy();
});
it('shares only after a tap and confirms before deleting', async () => {
  const share = jest
    .spyOn(Share, 'share')
    .mockResolvedValue({ action: Share.sharedAction, activityType: undefined });
  const remove = jest.fn(async () => true);
  const deleted = jest.fn();
  useRunHistoryStore.setState({ remove });
  await render(<RunResults result={result()} allowDelete onDeleted={deleted} />);
  expect(share).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByText('Share summary'));
  expect(share).toHaveBeenCalledWith({ message: expect.stringContaining('Time: 8.5 s') });
  await fireEvent.press(screen.getByText('Delete run…'));
  expect(remove).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByText('Delete run'));
  expect(remove).toHaveBeenCalledWith('run1');
  expect(deleted).toHaveBeenCalled();
  share.mockRestore();
});
it('does not present partial cancelled time as a completed result', async () => {
  await render(<RunResults result={result({ status: 'cancelled', reason: 'user' })} />);
  expect(screen.getByText('Run cancelled')).toBeTruthy();
  expect(screen.getByText('Partial time: 8.5 s · not a result')).toBeTruthy();
  expect(screen.queryByText('Personal best · this vehicle and test')).toBeNull();
});
it('shows an empty state and a recoverable load error', async () => {
  useRunHistoryStore.setState({ runs: [], error: 'Could not read run history. Try again.' });
  await render(<RunHistory onBack={jest.fn()} />);
  expect(screen.getByText(/No runs here yet/)).toBeTruthy();
  expect(screen.getByText('Retry history')).toBeTruthy();
});
