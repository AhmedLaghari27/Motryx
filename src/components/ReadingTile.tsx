import React from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { arcPath } from '@/utils/gaugeGeometry';
import { statusColor } from '@/theme/statusColor';
import { useTheme } from '@/theme/ThemeProvider';
import { radius, spacing } from '@/theme/tokens';
import type { Reading, ReadingStatus } from '@/types/telemetry';
import { describeReading, readingMetadata } from '@/utils/readingDisplay';
import { ReadingStatusPill } from './ReadingStatusPill';
import { Skeleton } from './Skeleton';
import { Text, type TextTone } from './Text';

type Props = {
  label: string;
  reading: Reading;
  now: number;
  decimals?: number;
  /** Set when there is no reading yet: says why, instead of a loading state. */
  waiting?: string;
  style?: StyleProp<ViewStyle>;
  /** How the value is drawn. The number, unit and status are always shown, whatever the style. */
  display?: 'tile' | 'gauge' | 'bar';
  /**
   * Where the value sits on the gauge or bar, 0..1. Null draws the empty track: there is no
   * number to place (waiting, unsupported, error), and the dial never shows a made-up position.
   */
  fill?: number | null;
  /** The two ends of the drawn range, already in display units */
  rangeText?: { min: string; max: string };
  /** An extra line under the value, such as "Outside the gauge range" */
  note?: string | null;
};

export const VALUE_TONE: Record<ReadingStatus, TextTone> = {
  live: 'primary',
  stale: 'stale',
  unsupported: 'disabled',
  unknown: 'secondary',
  error: 'error',
};

/**
 * One sensor, in one of five honest states. Value, unit, status and source all come
 * from the same Reading so they can never disagree.
 */
export const ReadingTile = React.memo(function ReadingTile({
  label,
  reading,
  now,
  decimals = 0,
  waiting,
  style,
  display = 'tile',
  fill = null,
  rangeText,
  note = null,
}: Props) {
  const { colors } = useTheme();
  const view = describeReading(reading, now, decimals);
  const color = statusColor(colors, reading.status);
  // Only live and stale readings have a position worth drawing; stale is drawn in its own dimmer colour.
  const drawnFill = reading.status === 'live' || reading.status === 'stale' ? fill : null;

  return (
    <View
      accessible
      accessibilityLabel={
        waiting
          ? `${label}, ${waiting}`
          : `${label}, ${view.valueText} ${view.unitText}, ${view.statusLabel}${
              rangeText ? `, scale ${rangeText.min} to ${rangeText.max}` : ''
            }${note ? `, ${note}` : ''}`.replace(/\s+/g, ' ')
      }
      style={[
        styles.tile,
        {
          backgroundColor: colors.surface,
          borderColor: reading.status === 'error' ? colors.error : colors.border,
          borderStyle: reading.status === 'stale' ? 'dashed' : 'solid',
        },
        style,
      ]}
    >
      <Text variant="label" tone="secondary">
        {label}
      </Text>

      {display === 'gauge' ? (
        <Dial fill={drawnFill} color={color} track={colors.border} rangeText={rangeText} />
      ) : null}

      <View style={[styles.valueRow, display === 'gauge' && styles.valueCenter]}>
        {reading.status === 'unknown' && !waiting ? (
          <Skeleton width={72} height={36} />
        ) : (
          <Text variant="value" numeric tone={VALUE_TONE[reading.status]} numberOfLines={1} adjustsFontSizeToFit>
            {view.valueText}
          </Text>
        )}
        {view.unitText ? (
          <Text variant="unit" tone="secondary">
            {view.unitText}
          </Text>
        ) : null}
      </View>

      {display === 'bar' ? <Bar fill={drawnFill} color={color} track={colors.border} rangeText={rangeText} /> : null}

      <ReadingStatusPill status={reading.status} label={view.statusLabel} />
      <Text variant="caption" tone={reading.status === 'error' ? 'error' : 'secondary'} >
        {waiting ?? view.detail ?? ''}
      </Text>
      <Text variant="caption" tone="secondary">{readingMetadata(reading, now)}</Text>
      {note && !waiting ? (
        <Text variant="caption" tone="warn">
          {note}
        </Text>
      ) : null}
    </View>
  );
});

const DIAL = 120;

/** The 240-degree dial from the onboarding hero, as a track with the value's share filled in. */
function Dial({ fill, color, track, rangeText }: { fill: number | null; color: string; track: string; rangeText?: Props['rangeText'] }) {
  const c = DIAL / 2;
  const r = c - 8;
  return (
    <View style={styles.dial}>
      <Svg width={DIAL} height={DIAL * 0.8} viewBox={`0 0 ${DIAL} ${DIAL * 0.8}`}>
        <Path d={arcPath(c, c, r, 0, 1)} stroke={track} strokeWidth={8} strokeLinecap="round" fill="none" />
        {fill !== null && fill > 0 ? (
          <Path d={arcPath(c, c, r, 0, fill)} stroke={color} strokeWidth={8} strokeLinecap="round" fill="none" />
        ) : null}
      </Svg>
      {rangeText ? (
        <View style={styles.ends}>
          <Text variant="caption" tone="secondary">
            {rangeText.min}
          </Text>
          <Text variant="caption" tone="secondary">
            {rangeText.max}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

/** A horizontal bar with the value's share filled in. */
function Bar({ fill, color, track, rangeText }: { fill: number | null; color: string; track: string; rangeText?: Props['rangeText'] }) {
  return (
    <View>
      <View style={[styles.barTrack, { backgroundColor: track }]}>
        {fill !== null ? <View style={[styles.barFill, { backgroundColor: color, width: `${Math.round(fill * 100)}%` }]} /> : null}
      </View>
      {rangeText ? (
        <View style={styles.ends}>
          <Text variant="caption" tone="secondary">
            {rangeText.min}
          </Text>
          <Text variant="caption" tone="secondary">
            {rangeText.max}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  dial: { alignItems: 'center' },
  ends: { flexDirection: 'row', justifyContent: 'space-between', alignSelf: 'stretch' },
  valueCenter: { justifyContent: 'center' },
  barTrack: { height: 8, borderRadius: 4, overflow: 'hidden' },
  barFill: { height: 8, borderRadius: 4 },
  tile: { borderRadius: radius.tile, borderWidth: 1, padding: spacing.lg, gap: spacing.sm, minHeight: 132 },
  valueRow: { flexDirection: 'row', alignItems: 'baseline', gap: spacing.xs + 2, minHeight: 40 },
});
