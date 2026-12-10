/* eslint-disable @typescript-eslint/no-require-imports -- jest.mock factories must use require */
import React from 'react';
import { SectionList } from 'react-native';
import type { CatalogItem, CatalogSection } from '@/features/live-data/catalog';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { poller, telemetry } from '@/core/telemetry/instances';
import { LiveDataScreen } from '@/features/live-data/LiveDataScreen';
import { useConnectionStore } from '@/state/connection.store';
import { useDiscoveryStore } from '@/state/discovery.store';

jest.mock('react-native/Libraries/Lists/SectionList', () => {
  const React = require('react');
  const Actual = jest.requireActual('react-native/Libraries/Lists/SectionList').default;
  return { __esModule: true, default: jest.fn((props) => React.createElement(Actual, props)) };
});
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

beforeEach(() => {
  telemetry.clear();
  poller.setSupported([0x0c]);
  useConnectionStore.setState({ state: 'connected', target: null });
  useDiscoveryStore.setState({
    status: 'ready', warnings: [], error: null,
    capabilities: { discoveredAt: 1, supportedPids: [0x0c], highestRangeBase: 0x40, complete: true },
  });
});

it('handles section viewability and displays incoming live readings', async () => {
  await render(<LiveDataScreen />);
  const props = jest.mocked(SectionList).mock.calls.at(-1)![0] as unknown as {
    sections: CatalogSection[];
    keyExtractor: (item: CatalogItem | CatalogSection, index: number) => string;
    onViewableItemsChanged: (event: { viewableItems: { item: CatalogItem | CatalogSection; index: number | null }[] }) => void;
  };
  const list = { props };
  const section = list.props.sections[0]!;
  const item = section.data[0]!;
  // VirtualizedSectionList also calls keyExtractor for header/footer tokens.
  expect(() => list.props.keyExtractor(section, 0)).not.toThrow();
  expect(list.props.keyExtractor(item, 0)).toBe('engine.rpm');
  expect(list.props.keyExtractor(section, 0)).toBe(`section:${section.category}`);
  // Keys survive filtering/reordering and do not depend on the displayed section title.
  expect(list.props.keyExtractor({ ...section, title: 'Translated title' }, 5))
    .toBe(list.props.keyExtractor(section, 0));
  expect(list.props.keyExtractor(item, 5)).toBe('engine.rpm');
  expect(list.props.keyExtractor(section, 0)).not.toBe(list.props.keyExtractor(item, 0));
  await act(async () => {
    list.props.onViewableItemsChanged({ viewableItems: [
      { item: section, index: null }, { item, index: 0 },
    ] });
  });
  expect([...poller.getActive().keys()]).toEqual([0x0c]);
  await act(async () => {
    telemetry.set({ sensorId: 'engine.rpm', value: 1726, unit: 'rpm', status: 'live', source: 'OBD-II Mode 01', timestamp: Date.now() });
  });
  expect(screen.getByText(/1,?726/)).toBeTruthy();
  await fireEvent.changeText(screen.getByPlaceholderText(/Name, category or PID/), 'no matching sensor');
  expect(screen.getByText('No sensors match your search.')).toBeTruthy();
});
