/* eslint-disable @typescript-eslint/no-require-imports -- jest.mock factories must use require */
import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { ConnectionManager } from '@/core/obd/adapter/ConnectionManager';
import { DiagnosticsScreen } from '@/features/diagnostics/DiagnosticsScreen';
import { SimulatedElm327Transport } from '@/dev/SimulatedElm327Transport';
import { useConnectionStore } from '@/state/connection.store';
import { useDiagnosticsStore } from '@/state/diagnostics.store';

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
jest.mock('@react-navigation/native', () => ({ useNavigation: () => ({ navigate: jest.fn() }) }));
jest.mock('@/theme/ThemeProvider', () => {
  const { colorsByMode } = jest.requireActual('@/theme/tokens');
  return { useTheme: () => ({ mode: 'night', colors: colorsByMode.night }) };
});

describe('DiagnosticsScreen', () => {
  it('reads codes, requires a hold to clear, and forgets results on disconnect', async () => {
    const manager = new ConnectionManager(new SimulatedElm327Transport({ scenario: 'faults' }));
    useConnectionStore.getState().attach(manager);
    await manager.connect({ id: 's', name: 'Sim', kind: 'ble', simulated: true });
    await render(<DiagnosticsScreen />);

    await act(async () => useDiagnosticsStore.getState().read());
    expect(screen.getByText('P0301')).toBeTruthy();
    expect(screen.getByText('Check-engine light: On')).toBeTruthy();
    // No vehicle in the garage, so the reading cannot be kept, and the screen says so.
    expect(screen.getByText('Add a vehicle in Garage to keep a fault code history.')).toBeTruthy();

    await fireEvent.press(screen.getByText('Clear codes…'));
    await fireEvent.press(screen.getByLabelText('Hold to clear codes')); // a tap does nothing
    expect(screen.getByText('P0301')).toBeTruthy();

    await act(async () => {
      await fireEvent(screen.getByLabelText('Hold to clear codes'), 'longPress');
      await new Promise((resolve) => setTimeout(resolve, 100));
    });
    expect(screen.getByText('The car accepted the clear request.')).toBeTruthy();
    expect(screen.queryByText('P0301')).toBeNull();

    await act(async () => {
      await manager.disconnect();
      useConnectionStore.getState().detach();
    });
    expect(useDiagnosticsStore.getState().report).toBeNull();
    expect(screen.getByText('Connect to read fault codes')).toBeTruthy();
  });
});
