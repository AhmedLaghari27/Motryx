/* eslint-disable @typescript-eslint/no-require-imports -- jest.mock factories must use require */
import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { telemetry } from '@/core/telemetry/instances';
import { LiveDataScreen } from '@/features/live-data/LiveDataScreen';
import { useConnectionStore } from '@/state/connection.store';
import { useDiscoveryStore } from '@/state/discovery.store';
import { useDashboardStore } from '@/state/dashboard.store';
import { activePage, LIMITS } from '@/core/dashboard/model';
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

const state = () => useDashboardStore.getState().state;
const ids = () => activePage(state()).tiles.map((t) => t.sensorId);

beforeEach(() => {
  telemetry.clear();
  useConnectionStore.setState({ state: 'connected', target: { id: 's', name: 'Sim', kind: 'ble', simulated: true } });
  useDiscoveryStore.setState({
    status: 'ready',
    capabilities: { discoveredAt: 1, supportedPids: [0x0c, 0x05, 0x0d], highestRangeBase: 0x40, complete: true },
  });
});

describe('Live Data + button', () => {
  it('adds to and removes from the open page, and says which page that is', async () => {
    setCockpit([]);
    await render(<LiveDataScreen />);
    expect(screen.getByText(/adds to your cockpit: Main · Page 1/)).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('Add Engine RPM to cockpit'));
    expect(ids()).toEqual(['engine.rpm']);
    await fireEvent.press(screen.getByLabelText('Remove Engine RPM from cockpit'));
    expect(ids()).toEqual([]);
  });

  it('follows the page and layout that are open', async () => {
    setCockpit(['engine.rpm']);
    await render(<LiveDataScreen />);
    await act(async () => {
      useDashboardStore.getState().addLayout('Track');
    });
    expect(screen.getByText(/adds to your cockpit: Track · Page 1/)).toBeTruthy();
    expect(screen.getByLabelText('Add Engine RPM to cockpit')).toBeTruthy();
  });

  it('says why when the page is full', async () => {
    setCockpit(Array.from({ length: LIMITS.tilesPerPage }, (_, i) => `x.${i}`));
    await render(<LiveDataScreen />);
    await fireEvent.press(screen.getByLabelText('Add Engine RPM to cockpit'));
    expect(ids()).not.toContain('engine.rpm');
    expect(screen.getByText(/up to 16 sensors/)).toBeTruthy();
  });
});
