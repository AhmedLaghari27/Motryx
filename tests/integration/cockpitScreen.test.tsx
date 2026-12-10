/* eslint-disable @typescript-eslint/no-require-imports -- jest.mock factories must use require */
import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { poller, telemetry } from '@/core/telemetry/instances';
import { CockpitScreen } from '@/features/cockpit/CockpitScreen';
import { useConnectionStore } from '@/state/connection.store';
import { useDiscoveryStore } from '@/state/discovery.store';
import { useDashboardStore } from '@/state/dashboard.store';
import { activePage } from '@/core/dashboard/model';
import { setCockpit } from '../helpers/dashboard';

jest.mock('@/data/kvStorage', () => ({
  kvStorage: { getItem: async () => null, setItem: async () => undefined, removeItem: async () => undefined },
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
    Easing: { inOut: () => undefined, out: () => undefined, ease: undefined, quad: undefined, cubic: undefined },
  };
});
jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ navigate: jest.fn() }),
  useFocusEffect: (effect: () => void | (() => void)) => {
    const React = require('react');
    React.useEffect(effect, [effect]);
  },
}));
jest.mock('@/theme/ThemeProvider', () => {
  const { colorsByMode } = jest.requireActual('@/theme/tokens');
  return { useTheme: () => ({ mode: 'night', colors: colorsByMode.night }) };
});

const connected = () => {
  useConnectionStore.setState({ state: 'connected', target: { id: 's', name: 'Sim', kind: 'ble', simulated: true } });
  useDiscoveryStore.setState({
    status: 'ready',
    capabilities: { discoveredAt: 1, supportedPids: [0x0c], highestRangeBase: 0x40, complete: true },
  });
};

const choose = (dashboard: string[]) => setCockpit(dashboard);
const sensorIds = () => activePage(useDashboardStore.getState().state).tiles.map((t) => t.sensorId);

const layoutGrid = async () => {
  const label = screen.queryByText('Edit');
  expect(label).not.toBeNull();
  await act(async () => {
    const grid = screen.getByTestId('cockpit-grid');
    fireEvent(grid, 'layout', { nativeEvent: { layout: { width: 332 } } });
  });
};

beforeEach(() => {
  telemetry.clear();
  useConnectionStore.setState({ state: 'idle', target: null });
  useDiscoveryStore.setState({ status: 'idle', capabilities: null });
});

describe('CockpitScreen', () => {
  it('invites a first sensor when empty', async () => {
    choose([]);
    await render(<CockpitScreen />);
    expect(screen.getByText('No sensors on Page 1 yet')).toBeTruthy();
  });

  it('shows no number while not connected', async () => {
    choose(['engine.rpm']);
    await render(<CockpitScreen />);
    await layoutGrid();
    expect(screen.getByText('Not polling · not connected')).toBeTruthy();
    expect(screen.getByText('Not connected')).toBeTruthy();
    expect(screen.queryByText('Live')).toBeNull();
  });

  it('shows live and unsupported tiles honestly and polls the cockpit first', async () => {
    connected();
    poller.setSupported([0x0c]);
    choose(['engine.rpm', 'temp.coolant']);
    await render(<CockpitScreen />);
    await layoutGrid();
    await act(async () => {
      telemetry.set({ sensorId: 'engine.rpm', value: 1726, unit: 'rpm', status: 'live', source: 'OBD-II Mode 01', timestamp: Date.now() });
    });
    expect(screen.getByText(/1,?726/)).toBeTruthy();
    expect(screen.getByText('Unsupported by this vehicle')).toBeTruthy();
    expect(screen.getByText('Polling 1 sensor')).toBeTruthy();
    expect(poller.getActive().get(0x0c)).toBe('foreground');
  });

  it('reorders and removes sensors in edit mode', async () => {
    choose(['engine.rpm', 'temp.coolant']);
    await render(<CockpitScreen />);
    await fireEvent.press(screen.getByText('Edit'));
    const [first] = sensorIds();
    await fireEvent.press(screen.getAllByLabelText(/^Move (?!page).* later$/)[0]!);
    expect(sensorIds()[1]).toBe(first);
    await fireEvent.press(screen.getAllByLabelText(/Remove .* from this page/)[0]!);
    expect(sensorIds()).toEqual([first]);
  });
});
