import { RunHistory } from '@/features/performance/RunHistory';
import React, { useCallback, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RootStackParamList } from '@/app/routes';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import {
  Button,
  Card,
  ErrorState,
  LoadingState,
  ReadingStatusPill,
  Screen,
  Text,
} from '@/components';
import { VALUE_TONE } from '@/components/ReadingTile';
import { QUALITY_LABEL } from '@/core/gps/quality';
import { qualityDetail, QUALITY_TONE, rateText, speedView } from '@/core/gps/gpsReading';
import type { LocationErrorCode } from '@/core/gps/types';
import { openAppSettings } from '@/core/permissions/service';
import { PermissionGate } from '@/features/permissions/PermissionGate';
import { useGpsStore } from '@/state/gps.store';
import { usePreferencesStore } from '@/state/preferences.store';
import { spacing } from '@/theme/tokens';
import { useNow } from '@/utils/useNow';
import { describeReading, readingMetadata, toDisplayReading } from '@/utils/readingDisplay';
import { convertSpeed, formatNumber } from '@/utils/units';

const OWNER = 'gps-screen';

const PROBLEM_TEXT: Record<LocationErrorCode, { title: string; message: string; action: string }> =
  {
    PERMISSION: {
      title: 'Location is not allowed',
      message: 'Allow location for Motryx in system settings to show your GPS speed.',
      action: 'Open settings',
    },
    SERVICES_OFF: {
      title: 'Location is turned off',
      message: 'Turn on Location in your phone’s quick settings, then try again.',
      action: 'Try again',
    },
    UNAVAILABLE: {
      title: 'GPS stopped',
      message: 'The phone stopped giving location. Check that Location is on, then try again.',
      action: 'Try again',
    },
  };

export function GpsScreen() {
  const [history, setHistory] = useState(false);
  if (history)
    return (
      <Screen>
        <RunHistory onBack={() => setHistory(false)} />
      </Screen>
    );
  return (
    <Screen scroll>
      <Button label="Run history" variant="secondary" onPress={() => setHistory(true)} />
      <PermissionGate kind="location">
        <GpsBody />
      </PermissionGate>
    </Screen>
  );
}

/** Speed from the phone's GPS. Works with no adapter. Tracking runs only while this screen is open. */
export function GpsBody() {
  const { status, problem, snapshot, start, stop, resetTrip } = useGpsStore();
  const unitSystem = usePreferencesStore((s) => s.prefs.unitSystem);
  const now = useNow(1000);
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();

  useFocusEffect(
    useCallback(() => {
      void start(OWNER);
      void activateKeepAwakeAsync('motryx-gps').catch(() => undefined);
      return () => {
        stop(OWNER);
        void deactivateKeepAwake('motryx-gps').catch(() => undefined);
      };
    }, [start, stop]),
  );

  if (status === 'error') {
    const text = PROBLEM_TEXT[problem ?? 'UNAVAILABLE'];
    return (
      <ErrorState
        icon="location"
        title={text.title}
        message={text.message}
        actionLabel={text.action}
        onAction={() => (problem === 'PERMISSION' ? void openAppSettings() : void start(OWNER))}
      />
    );
  }
  if (status === 'idle' || status === 'starting') return <LoadingState label="Starting GPS" />;

  const { reading, waiting } = speedView(snapshot);
  const shown = toDisplayReading(reading, unitSystem);
  const view = describeReading(shown, now, 0);
  const max = snapshot.maxSpeedKmh === null ? null : convertSpeed(snapshot.maxSpeedKmh, unitSystem);
  const tone = VALUE_TONE[reading.status];

  return (
    <>
      <Card>
        <View
          accessible
          accessibilityLabel={
            waiting
              ? `GPS speed, ${waiting}`
              : `GPS speed, ${view.valueText} ${view.unitText}, ${view.statusLabel}`.replace(
                  /\s+/g,
                  ' ',
                )
          }
          style={styles.speed}
        >
          <Text variant="label" tone="secondary">
            GPS speed
          </Text>
          <View style={styles.valueRow}>
            <Text variant="hero" numeric tone={tone} numberOfLines={1} adjustsFontSizeToFit>
              {waiting ? '—' : view.valueText}
            </Text>
            {view.unitText ? <Text tone="secondary">{view.unitText}</Text> : null}
          </View>
          <ReadingStatusPill status={reading.status} label={view.statusLabel} />
          <Text variant="caption" tone={reading.status === 'error' ? 'error' : 'secondary'}>
            {waiting ?? view.detail ?? ''}
          </Text>
      <Text variant="caption" tone="secondary">{readingMetadata(reading, now)}</Text>
        </View>
      </Card>

      <Card>
        <Text variant="label" tone="secondary">
          GPS quality
        </Text>
        <Text variant="title" tone={QUALITY_TONE[snapshot.quality]}>
          {QUALITY_LABEL[snapshot.quality]}
        </Text>
        <Text tone="secondary">{qualityDetail(snapshot)}</Text>
        <Text variant="caption" tone="secondary">
          {snapshot.accuracyM !== null
            ? `Accuracy about ${formatNumber(snapshot.accuracyM, 0)} m. `
            : ''}
          {rateText(snapshot)} {snapshot.samples} fixes used
          {snapshot.rejected.accuracy + snapshot.rejected.jump + snapshot.rejected.time > 0
            ? `, ${snapshot.rejected.accuracy + snapshot.rejected.jump + snapshot.rejected.time} rejected.`
            : '.'}
        </Text>
      </Card>

      <Card>
        <Text variant="label" tone="secondary">
          Top speed this trip
        </Text>
        <View style={styles.valueRow}>
          <Text variant="headline" numeric>
            {max ? formatNumber(max.value, 0) : '—'}
          </Text>
          <Text tone="secondary">{max?.unit ?? (unitSystem === 'imperial' ? 'mph' : 'km/h')}</Text>
        </View>
        <Text variant="caption" tone="secondary">
          Highest trusted GPS speed since the trip was reset.
        </Text>
        <Button label="Reset trip" variant="secondary" onPress={resetTrip} />
      </Card>

      <Button label="Performance tests" onPress={() => navigation.navigate('Performance')} />

      <Text variant="caption" tone="secondary">
        Speed comes from your phone’s GPS, not the car, so it can lag in tunnels and under cover.
        Set it up before you drive, and never use your phone while driving.
      </Text>
    </>
  );
}

const styles = StyleSheet.create({
  speed: { gap: spacing.sm },
  valueRow: { flexDirection: 'row', alignItems: 'baseline', gap: spacing.sm },
});
