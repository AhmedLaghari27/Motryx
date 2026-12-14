/* eslint-disable @typescript-eslint/no-require-imports -- Jest factories */
import React from 'react';
import { render, screen } from '@testing-library/react-native';
import { Dial } from '@/components/Dial';
import { ReadingTile } from '@/components/ReadingTile';
import { withTiming, cancelAnimation } from 'react-native-reanimated';
import type { Reading } from '@/types/telemetry';
const mockPositions: { value: number }[] = [];
let mockReduced = false;
jest.mock('react-native-reanimated', () => {
  const React = require('react');
  const { View } = require('react-native');
  return {
    __esModule: true,
    default: { View, createAnimatedComponent: (c: unknown) => c },
    useReducedMotion: () => mockReduced,
    useSharedValue: (n: number) => {
      const ref = React.useRef(null);
      if (!ref.current) {
        ref.current = {
          value: n,
          get() {
            return this.value;
          },
          set(v: number) {
            this.value = v;
          },
        };
        mockPositions.push(ref.current);
      }
      return ref.current;
    },
    useAnimatedProps: (fn: () => unknown) => fn(),
    useAnimatedStyle: () => ({}),
    withTiming: jest.fn((n: number) => n),
    cancelAnimation: jest.fn(),
  };
});
jest.mock('@/theme/ThemeProvider', () => ({
  useTheme: () => ({ colors: jest.requireActual('@/theme/tokens').nightColors }),
}));
const reading: Reading = {
  sensorId: 'engine.rpm',
  value: 3000,
  unit: 'rpm',
  source: 'OBD',
  timestamp: 1000,
  status: 'live',
};
beforeEach(() => {
  jest.clearAllMocks();
  mockPositions.length = 0;
  mockReduced = false;
});
it.each(['unknown', 'unsupported', 'error'] as const)(
  'never draws a %s needle even with a numeric payload',
  async (status) => {
    await render(<Dial reading={{ ...reading, status }} fill={0.5} />);
    expect(screen.queryByTestId('needle-engine.rpm')).toBeNull();
    expect(screen.getByText(status[0]!.toUpperCase() + status.slice(1))).toBeTruthy();
  },
);
it('draws real zero, but no needle for missing, waiting or non-finite data', async () => {
  const ui = await render(<Dial reading={{ ...reading, value: 0 }} fill={0} />);
  expect(screen.getByTestId('needle-engine.rpm')).toBeTruthy();
  await ui.rerender(<Dial reading={reading} fill={0.5} waiting="Waiting" />);
  expect(screen.queryByTestId('needle-engine.rpm')).toBeNull();
  await ui.rerender(<Dial reading={{ ...reading, value: NaN }} fill={0.5} />);
  expect(screen.queryByTestId('needle-engine.rpm')).toBeNull();
});
it('animates live changes, cancels on stale, and never animates stale updates', async () => {
  const ui = await render(<Dial reading={reading} fill={0.3} />);
  expect(withTiming).toHaveBeenCalledWith(0.3, { duration: 450 });
  await ui.rerender(<Dial reading={{ ...reading, value: 4000 }} fill={0.5} />);
  expect(withTiming).toHaveBeenCalledWith(0.5, { duration: 160 });
  jest.mocked(withTiming).mockClear();
  await ui.rerender(<Dial reading={{ ...reading, status: 'stale' }} fill={0.5} />);
  expect(cancelAnimation).toHaveBeenCalled();
  expect(withTiming).not.toHaveBeenCalled();
  await ui.rerender(<Dial reading={{ ...reading, status: 'stale' }} fill={0.7} />);
  expect(withTiming).not.toHaveBeenCalled();
  expect(mockPositions[0]!.value).toBe(0.5);
  await ui.unmount();
});
it('cockpit tiles also use the shared empty dial when waiting', async () => {
  await render(
    <ReadingTile
      label="RPM"
      reading={reading}
      now={2000}
      display="gauge"
      fill={0.5}
      waiting="Waiting for a reading"
    />,
  );
  expect(screen.queryByTestId('needle-engine.rpm')).toBeNull();
  expect(screen.queryByText('3,000')).toBeNull();
});

it('respects reduced motion for live changes', async () => {
  mockReduced = true;
  const ui = await render(<Dial reading={reading} fill={0.2} />);
  await ui.rerender(<Dial reading={{ ...reading, value: 4000 }} fill={0.5} />);
  expect(withTiming).not.toHaveBeenCalled();
  expect(mockPositions[0]!.value).toBe(0.5);
});
