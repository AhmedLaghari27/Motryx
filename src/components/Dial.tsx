import React, { useEffect, useRef, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Circle, G, Line, Path, Text as SvgText } from 'react-native-svg';
import Animated, {
  cancelAnimation,
  useAnimatedProps,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import type { Reading } from '@/types/telemetry';
import { useTheme } from '@/theme/ThemeProvider';
import { statusColor } from '@/theme/statusColor';
import { arcPath, polar, tickLine, valueToAngle } from '@/utils/gaugeGeometry';
import { Text } from './Text';

const Needle = Animated.createAnimatedComponent(Line);
const C = 150;
/** A position is meaningful only when status AND numeric data allow it. Waiting always wins. */
export function dialPosition(
  reading: Reading,
  fill: number | null,
  waiting?: string,
): number | null {
  return !waiting &&
    (reading.status === 'live' || reading.status === 'stale') &&
    typeof reading.value === 'number' &&
    Number.isFinite(reading.value) &&
    fill !== null &&
    Number.isFinite(fill)
    ? Math.max(0, Math.min(1, fill))
    : null;
}

type Props = {
  reading: Reading;
  fill: number | null;
  waiting?: string;
  size?: number;
  tickLabels?: readonly string[];
  redFrom?: number;
  children?: ReactNode;
};
/** One shared SVG instrument for cockpit and Drive. No needle exists for a missing reading. */
export const Dial = React.memo(function Dial({
  reading,
  fill,
  waiting,
  size = 120,
  tickLabels,
  redFrom,
  children,
}: Props) {
  const { colors } = useTheme();
  const target = dialPosition(reading, fill, waiting);
  const reduce = useReducedMotion();
  const position = useSharedValue(target ?? 0);
  const previous = useRef<{ status: string; identity: string; target: number | null } | null>(null);
  const identity = `${reading.sensorId}:${reading.source}`;
  useEffect(() => {
    cancelAnimation(position);
    if (target !== null) {
      const was = previous.current;
      if (reading.status === 'stale') {
        // Freeze at the last measured value, never at an invented intermediate animation value.
        position.set(
          was?.identity === identity && was.target !== null && was?.status === 'stale'
            ? was.target
            : target,
        );
      } else {
        position.set(
          reduce ||
            !was ||
            was.identity !== identity ||
            was.status !== 'live' ||
            was.target === null
            ? target
            : withTiming(target, { duration: 160 }),
        );
      }
    }
    previous.current = {
      status: reading.status,
      identity,
      target:
        reading.status === 'stale' &&
        previous.current?.status === 'stale' &&
        previous.current.identity === identity
          ? previous.current.target
          : target,
    };
    return () => cancelAnimation(position);
  }, [target, reading.status, identity, reduce, position]);
  const needleProps = useAnimatedProps(() => {
    const end = polar(C, C, 109, valueToAngle(position.get()));
    return { x2: end.x, y2: end.y };
  });
  const color = statusColor(colors, reading.status);
  const state = waiting
    ? 'Waiting'
    : reading.status === 'unsupported'
      ? 'Unsupported'
      : reading.status === 'unknown'
        ? 'Unknown'
        : reading.status === 'error' || target === null
          ? 'Error'
          : '';
  return (
    <View style={{ width: size, height: size }} testID={`dial-${reading.sensorId}`}>
      <Svg width={size} height={size} viewBox="0 0 300 300" accessible={false}>
        <Scale labels={tickLabels} redFrom={redFrom} />
        {target !== null ? (
          <Needle
            testID={`needle-${reading.sensorId}`}
            x1={C}
            y1={C}
            animatedProps={needleProps}
            stroke={color}
            strokeWidth={3.5}
            strokeLinecap="round"
          />
        ) : null}
        <Circle cx={C} cy={C} r={66} fill={colors.surface} />
      </Svg>
      <View pointerEvents="none" style={styles.center}>
        {children ??
          (state ? (
            <Text variant="caption" tone="secondary">
              {state}
            </Text>
          ) : null)}
      </View>
    </View>
  );
});

const Scale = React.memo(function Scale({
  labels,
  redFrom,
}: {
  labels?: readonly string[];
  redFrom?: number;
}) {
  const { colors } = useTheme();
  const divisions = labels ? Math.max(1, labels.length - 1) : 8;
  return (
    <G>
      <Circle cx={C} cy={C} r={144} fill={colors.surface} stroke={colors.border} strokeWidth={1} />
      <Path d={arcPath(C, C, 132, 0, 1)} stroke={colors.border} strokeWidth={4} fill="none" />
      {redFrom !== undefined && redFrom >= 0 && redFrom < 1 ? (
        <Path
          d={arcPath(C, C, 132, redFrom, 1)}
          stroke={colors.error}
          strokeWidth={5}
          fill="none"
        />
      ) : null}
      {Array.from({ length: divisions * 5 + 1 }, (_, i) => (
        <Line
          key={i}
          {...tickLine(C, C, i % 5 === 0 ? 112 : 120, 127, i / (divisions * 5))}
          stroke={
            redFrom !== undefined && i / (divisions * 5) >= redFrom
              ? colors.error
              : colors.textSecondary
          }
          strokeWidth={i % 5 === 0 ? 2 : 1}
        />
      ))}
      {labels?.map((label, i) => {
        const p = polar(C, C, 94, valueToAngle(i / divisions));
        return (
          <SvgText
            key={i}
            x={p.x}
            y={p.y + 5}
            fill={colors.textSecondary}
            fontSize={14}
            fontWeight="600"
            textAnchor="middle"
          >
            {label}
          </SvgText>
        );
      })}
    </G>
  );
});
const styles = StyleSheet.create({
  center: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    justifyContent: 'center',
    alignItems: 'center',
  },
});
