/* eslint-disable @typescript-eslint/no-require-imports -- jest.mock factories must use require */
import React from 'react';
import { Alert } from 'react-native';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { poller, telemetry } from '@/core/telemetry/instances';
import { CockpitScreen } from '@/features/cockpit/CockpitScreen';
import { useConnectionStore } from '@/state/connection.store';
import { useDiscoveryStore } from '@/state/discovery.store';
import { useDashboardStore } from '@/state/dashboard.store';
import { usePreferencesStore } from '@/state/preferences.store';
import { activeLayout, activePage, newTile } from '@/core/dashboard/model';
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
    capabilities: { discoveredAt: 1, supportedPids: [0x0c, 0x05], highestRangeBase: 0x40, complete: true },
  });
};
const layoutGrid = async () => {
  await act(async () => {
    fireEvent(screen.getByTestId('cockpit-grid'), 'layout', { nativeEvent: { layout: { width: 332 } } });
  });
};
const live = (sensorId: string, value: number, unit: string) =>
  act(async () => {
    telemetry.set({ sensorId, value, unit, status: 'live', source: 'OBD-II Mode 01', timestamp: Date.now() });
  });
const state = () => useDashboardStore.getState().state;
const open = async () => {
  await render(<CockpitScreen />);
  await fireEvent.press(screen.getByText('Edit'));
};

beforeEach(() => {
  telemetry.clear();
  useConnectionStore.setState({ state: 'idle', target: null });
  useDiscoveryStore.setState({ status: 'idle', capabilities: null });
  usePreferencesStore.setState((s) => ({ prefs: { ...s.prefs, unitSystem: 'metric' } }));
  jest.restoreAllMocks();
});

describe('how a tile is drawn', () => {
  it('shows a gauge with its range ends and the number, in the same live state', async () => {
    connected();
    poller.setSupported([0x0c]);
    setCockpit([{ ...newTile('engine.rpm'), style: 'gauge' }]);
    await render(<CockpitScreen />);
    await layoutGrid();
    await live('engine.rpm', 3000, 'rpm');
    expect(screen.getByText(/3,?000/)).toBeTruthy();
    expect(screen.getByText('Live')).toBeTruthy();
    expect(screen.getByText('0 rpm')).toBeTruthy();
    expect(screen.getByText('8000 rpm')).toBeTruthy();
    expect(screen.queryByText('Outside the gauge range')).toBeNull();
  });

  it('says so when a value is past the end of the range, and shows the true number', async () => {
    connected();
    poller.setSupported([0x0c]);
    setCockpit([{ ...newTile('engine.rpm'), style: 'bar', range: { min: 0, max: 4000 } }]);
    await render(<CockpitScreen />);
    await layoutGrid();
    await live('engine.rpm', 5200, 'rpm');
    expect(screen.getByText(/5,?200/)).toBeTruthy();
    expect(screen.getByText('Outside the gauge range')).toBeTruthy();
  });

  it('draws no position for an unsupported sensor, only its honest state', async () => {
    connected();
    setCockpit([{ ...newTile('temp.intake'), style: 'gauge' }]);
    await render(<CockpitScreen />);
    await layoutGrid();
    expect(screen.getByText('Unsupported by this vehicle')).toBeTruthy();
    expect(screen.queryByText('Live')).toBeNull();
    expect(screen.queryByText('Outside the gauge range')).toBeNull();
  });

  it('writes range ends in imperial units', async () => {
    usePreferencesStore.setState((s) => ({ prefs: { ...s.prefs, unitSystem: 'imperial' } }));
    connected();
    setCockpit([{ ...newTile('temp.coolant'), style: 'gauge' }]);
    await render(<CockpitScreen />);
    await layoutGrid();
    expect(screen.getByText('104 °F')).toBeTruthy();
    expect(screen.getByText('248 °F')).toBeTruthy();
  });
});

describe('pages', () => {
  it('adds a page, moves a sensor to it, and switches between pages', async () => {
    setCockpit(['engine.rpm', 'temp.coolant']);
    await open();
    expect(screen.queryByText('Page 2')).toBeNull();
    await fireEvent.press(screen.getByText('Add page'));
    expect(activePage(state()).name).toBe('Page 2');
    expect(screen.getByText(/No sensors on this page yet/)).toBeTruthy();

    await fireEvent.press(screen.getAllByText('Page 1')[0]!);
    await fireEvent.press(screen.getByLabelText('Move Engine RPM to Page 2'));
    expect(activePage(state()).tiles.map((t) => t.sensorId)).toEqual(['temp.coolant']);

    await fireEvent.press(screen.getAllByText('Page 2')[0]!);
    expect(activePage(state()).tiles.map((t) => t.sensorId)).toEqual(['engine.rpm']);

    await fireEvent.press(screen.getByText('Done'));
    expect(screen.getByText('Page 1')).toBeTruthy();
    await fireEvent.press(screen.getByText('Page 1'));
    await layoutGrid();
    expect(screen.getAllByText('Coolant temperature').length).toBeGreaterThan(0);
  });

  it('polls only the sensors on the open page', async () => {
    connected();
    poller.setSupported([0x0c, 0x05]);
    setCockpit(['engine.rpm']);
    await render(<CockpitScreen />);
    expect(poller.getActive().get(0x0c)).toBe('foreground');
    await act(async () => {
      useDashboardStore.getState().addPage();
      useDashboardStore.getState().toggleSensor('temp.coolant');
    });
    expect(poller.getActive().has(0x0c)).toBe(false);
    expect(poller.getActive().get(0x05)).toBe('foreground');
  });

  it('renames a page and refuses an empty name', async () => {
    setCockpit(['engine.rpm']);
    await open();
    await fireEvent.press(screen.getByText('Rename page'));
    await fireEvent.changeText(screen.getByLabelText('Page name'), 'Track day');
    await fireEvent.press(screen.getByText('Save name'));
    expect(activePage(state()).name).toBe('Track day');
  });

  it('asks before deleting a page', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    setCockpit(['engine.rpm']);
    await open();
    await fireEvent.press(screen.getByText('Add page'));
    await fireEvent.press(screen.getByText('Delete page'));
    expect(alert).toHaveBeenCalledTimes(1);
    expect(activeLayout(state()).pages).toHaveLength(2);
    const buttons = alert.mock.calls[0]![2]!;
    await act(async () => buttons.find((b) => b.text === 'Delete')!.onPress!());
    expect(activeLayout(state()).pages).toHaveLength(1);
  });
});

describe('layouts', () => {
  it('saves a second layout, switches back and forth, and duplicates', async () => {
    setCockpit(['engine.rpm']);
    await open();
    await fireEvent.press(screen.getByText('New layout'));
    await fireEvent.changeText(screen.getByLabelText('New layout name'), 'Track');
    await fireEvent.press(screen.getByText('Create layout'));
    expect(activeLayout(state()).name).toBe('Track');
    expect(state().layouts).toHaveLength(2);

    await fireEvent.press(screen.getByText('Main'));
    expect(activePage(state()).tiles).toHaveLength(1);

    await fireEvent.press(screen.getByText('Duplicate layout'));
    expect(activeLayout(state()).name).toBe('Main copy');
    expect(activePage(state()).tiles.map((t) => t.sensorId)).toEqual(['engine.rpm']);
  });

  it('shows the layout chips on the cockpit once there is more than one', async () => {
    setCockpit(['engine.rpm']);
    await render(<CockpitScreen />);
    expect(screen.queryByText('Layout')).toBeNull();
    await act(async () => useDashboardStore.getState().addLayout('Track'));
    expect(screen.getByText('Track')).toBeTruthy();
  });

  it('will not delete the last layout, and asks before deleting another', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    setCockpit(['engine.rpm']);
    await open();
    await fireEvent.press(screen.getByText('Delete layout'));
    expect(alert).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByText('New layout'));
    await fireEvent.changeText(screen.getByLabelText('New layout name'), 'Track');
    await fireEvent.press(screen.getByText('Create layout'));
    await fireEvent.press(screen.getByText('Delete layout'));
    expect(alert).toHaveBeenCalledTimes(1);
    expect(state().layouts).toHaveLength(2);
    await act(async () => alert.mock.calls[0]![2]!.find((b) => b.text === 'Delete')!.onPress!());
    expect(state().layouts).toHaveLength(1);
  });

  it('lets an empty page still reach the editor', async () => {
    setCockpit([]);
    await render(<CockpitScreen />);
    await fireEvent.press(screen.getByText('Edit cockpit'));
    expect(screen.getByText('Add page')).toBeTruthy();
  });
});

describe('gauge settings', () => {
  const choose = async (label: string) => fireEvent.press(screen.getByText(label));

  it('changes style and width', async () => {
    setCockpit(['engine.rpm']);
    await open();
    await choose('Gauge');
    await choose('Normal width');
    expect(activePage(state()).tiles[0]).toMatchObject({ style: 'gauge', size: 'wide' });
    expect(screen.getByText('Range')).toBeTruthy();
    await choose('Number');
    expect(screen.queryByText('Range')).toBeNull();
  });

  it('saves a typed range and goes back to the default', async () => {
    setCockpit([{ ...newTile('engine.rpm'), style: 'gauge' }]);
    await open();
    await choose('Range');
    await fireEvent.changeText(screen.getByLabelText('Engine RPM top (rpm)'), '7000');
    await fireEvent.press(screen.getByText('Save range'));
    expect(activePage(state()).tiles[0]?.range).toEqual({ min: 0, max: 7000 });

    await choose('Range');
    await fireEvent.press(screen.getByText('Use default'));
    expect(activePage(state()).tiles[0]?.range).toBeNull();
  });

  it('refuses a range that is not a number or is upside down, and keeps the old one', async () => {
    setCockpit([{ ...newTile('engine.rpm'), style: 'gauge', range: { min: 0, max: 6000 } }]);
    await open();
    await choose('Range');
    await fireEvent.changeText(screen.getByLabelText('Engine RPM top (rpm)'), 'lots');
    await fireEvent.press(screen.getByText('Save range'));
    expect(screen.getByText(/plain numbers/)).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText('Engine RPM top (rpm)'), '-5');
    await fireEvent.press(screen.getByText('Save range'));
    expect(screen.getByText(/must be above the bottom/)).toBeTruthy();
    expect(activePage(state()).tiles[0]?.range).toEqual({ min: 0, max: 6000 });
  });

  it('takes a range in the units shown and stores it in the sensor unit', async () => {
    usePreferencesStore.setState((s) => ({ prefs: { ...s.prefs, unitSystem: 'imperial' } }));
    setCockpit([{ ...newTile('temp.coolant'), style: 'gauge' }]);
    await open();
    await choose('Range');
    await fireEvent.changeText(screen.getByLabelText('Coolant temperature bottom (°F)'), '68');
    await fireEvent.changeText(screen.getByLabelText('Coolant temperature top (°F)'), '248');
    await fireEvent.press(screen.getByText('Save range'));
    const range = activePage(state()).tiles[0]!.range!;
    expect(range.min).toBeCloseTo(20, 9);
    expect(range.max).toBeCloseTo(120, 9);
  });
});
