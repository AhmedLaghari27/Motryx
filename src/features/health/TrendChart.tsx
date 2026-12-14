import React from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Circle, Line, Path } from 'react-native-svg';
import { Text } from '@/components';
import { useTheme } from '@/theme/ThemeProvider';
import { spacing } from '@/theme/tokens';

export type ChartPoint = { x: number; y: number };

const W = 300;
const H = 120;
const PAD = 10;

/** Pure: points scaled into the drawing box. Equal values sit in the middle, not on an edge. */
export function scalePoints(points: readonly ChartPoint[]): { x: number; y: number }[] {
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  return points.map((p) => ({
    x: x1 === x0 ? W / 2 : PAD + ((p.x - x0) / (x1 - x0)) * (W - 2 * PAD),
    y: y1 === y0 ? H / 2 : H - PAD - ((p.y - y0) / (y1 - y0)) * (H - 2 * PAD),
  }));
}

type Props = { points: readonly ChartPoint[]; low: string; high: string; first: string; last: string; label: string };

/** Session averages, oldest to newest. The axis shows only its two ends, as words, never a verdict. */
export function TrendChart({ points, low, high, first, last, label }: Props) {
  const { colors } = useTheme();
  if (points.length < 2) return null;
  const scaled = scalePoints(points);
  const path = scaled.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={label} style={styles.wrap}>
      <View style={styles.row}>
        <View style={styles.ends}>
          <Text variant="caption" tone="secondary">
            {high}
          </Text>
          <Text variant="caption" tone="secondary">
            {low}
          </Text>
        </View>
        <Svg width="100%" height={H} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" style={styles.svg}>
          <Line x1={PAD} y1={H - PAD} x2={W - PAD} y2={H - PAD} stroke={colors.border} strokeWidth={1} />
          <Path d={path} stroke={colors.accent} strokeWidth={2} fill="none" strokeLinejoin="round" />
          {scaled.map((p, i) => (
            <Circle key={i} cx={p.x} cy={p.y} r={3} fill={colors.accent} />
          ))}
        </Svg>
      </View>
      <View style={styles.dates}>
        <Text variant="caption" tone="secondary">
          {first}
        </Text>
        <Text variant="caption" tone="secondary">
          {last}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: spacing.xs },
  row: { flexDirection: 'row', gap: spacing.sm },
  ends: { justifyContent: 'space-between', alignItems: 'flex-end', minWidth: 56 },
  svg: { flex: 1 },
  dates: { flexDirection: 'row', justifyContent: 'space-between', paddingLeft: 56 + spacing.sm },
});
