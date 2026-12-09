import React, { useEffect } from 'react';
import { StyleSheet, View, useWindowDimensions } from 'react-native';
import { Button, Text } from '@/components';
import { QUALITY_LABEL } from '@/core/gps/quality';
import { QUALITY_TONE } from '@/core/gps/gpsReading';
import type { RunState } from '@/core/performance/machine';
import { emptyMeasurement } from '@/core/performance/measurement';
import { useGpsStore } from '@/state/gps.store';
import { usePerformanceStore } from '@/state/performance.store';
import { usePreferencesStore } from '@/state/preferences.store';
import { spacing } from '@/theme/tokens';
import { convertSpeed } from '@/utils/units';
import { successHaptic } from '@/utils/haptics';

type Props = { run: Extract<RunState, { phase: 'measuring' | 'completed' }> };

/** GPS-paced numbers never extrapolate past the last accepted fix. */
export function RunScreen({ run }: Props) {
  const gps = useGpsStore((s) => s.snapshot);
  const units = usePreferencesStore((s) => s.prefs.unitSystem);
  const { width, height } = useWindowDimensions();
  const wide = width > height;
  const done = run.phase === 'completed';
  const m = run.measurement ?? emptyMeasurement();
  const waiting = m.startedAt === null;
  const speed = m.speedKmh === null ? null : convertSpeed(m.speedKmh, units);
  const distance = units === 'imperial' ? m.distanceM / 0.3048 : m.distanceM;
  const stateLabel = done ? 'Finished' : waiting ? 'Waiting for start' : 'Measuring';
  useEffect(() => {
    if (done) successHaptic();
  }, [done]);
  return (
    <View style={styles.fill}>
      <Text variant="title">{run.test.label}</Text>
      <Text accessibilityLiveRegion="polite" tone={done ? 'live' : 'accent'}>
        {stateLabel}
      </Text>
      <View style={[styles.readouts, wide && styles.wide]}>
        <View style={styles.block}>
          <Text variant="label" tone="secondary">
            GPS speed
          </Text>
          <Text
            variant="hero"
            numeric
            numberOfLines={1}
            adjustsFontSizeToFit
            accessibilityLabel={`GPS speed ${speed ? Math.round(speed.value) + ' ' + speed.unit : 'unavailable'}`}
          >
            {speed ? Math.round(speed.value) : '—'}
          </Text>
          <Text tone="secondary">{units === 'imperial' ? 'mph' : 'km/h'}</Text>
        </View>
        <View style={styles.metrics}>
          <View style={styles.block}>
            <Text variant="label" tone="secondary">
              Elapsed time
            </Text>
            <Text
              variant="value"
              numeric
              accessibilityLabel={`Elapsed time ${(m.elapsedMs / 1000).toFixed(1)} seconds`}
            >
              {(m.elapsedMs / 1000).toFixed(1)} s
            </Text>
          </View>
          <View style={styles.block}>
            <Text variant="label" tone="secondary">
              Distance
            </Text>
            <Text variant="value" numeric numberOfLines={1} adjustsFontSizeToFit>
              {Math.round(distance)} {units === 'imperial' ? 'ft' : 'm'}
            </Text>
          </View>
        </View>
      </View>
      <Text variant="label" tone={done ? 'secondary' : QUALITY_TONE[gps.quality]}>
        GPS ·{' '}
        {done
          ? `${m.samples} fixes · ${m.coarse ? 'Coarse timing' : 'Good quality'}`
          : `${QUALITY_LABEL[gps.quality]} · ${gps.rateHz === null ? 'Rate unknown' : gps.rateHz.toFixed(1) + ' Hz'}`}
      </Text>
      <Text variant="caption" tone="secondary">
        {done
          ? (m.coarse ? 'Coarse GPS timing. ' : 'GPS estimate. ') + 'This run is not saved.'
          : waiting
            ? run.test.kind === 'brake'
              ? 'Reach the start speed, then slow through it.'
              : run.test.kind === 'speed-range' && run.test.fromKmh > 0
                ? 'Timing starts when you cross the start speed.'
                : 'Timing starts above 1 km/h.'
            : `${m.samples} fixes · ${m.coarse ? 'Coarse timing' : 'GPS estimate'} · Updates with each fix`}
      </Text>
      {done ? (
        <Button label="Back to tests" onPress={() => usePerformanceStore.getState().reset()} />
      ) : (
        <Button
          label="Stop"
          variant="destructive"
          style={styles.stop}
          onPress={() => usePerformanceStore.getState().cancel()}
        />
      )}
    </View>
  );
}
const styles = StyleSheet.create({
  fill: { flex: 1, gap: spacing.sm },
  readouts: { flex: 1, justifyContent: 'center', gap: spacing.lg },
  wide: { flexDirection: 'row', alignItems: 'center' },
  block: { flexShrink: 1, alignItems: 'center' },
  metrics: { flexDirection: 'row', justifyContent: 'space-around', gap: spacing.lg, flexShrink: 1 },
  stop: { minHeight: 56, justifyContent: 'center' },
});
