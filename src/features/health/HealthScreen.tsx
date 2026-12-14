import React, { useCallback } from 'react';
import { Alert, Share, StyleSheet, View } from 'react-native';
import { useFocusEffect, useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RootStackParamList } from '@/app/routes';
import { Badge, Button, Card, Chip, EmptyState, ErrorState, LoadingState, Screen, Text } from '@/components';
import { codeSection, dtcCsv, maintenanceCsv, maintenanceSection, renderReportText, trendSection, trendsCsv, CAVEATS } from '@/core/health/report';
import { useHealthStore } from '@/state/health.store';
import { useVehicleStore } from '@/state/vehicle.store';
import { spacing } from '@/theme/tokens';
import { sensorUnit } from './format';
import { useHealthView } from './useHealthView';

/**
 * A plain summary of what Motryx has saved for one vehicle: fault codes, maintenance and sensor
 * trends, with the caveats beside them. It reports; it never diagnoses.
 */
export function HealthScreen() {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const params = useRoute<RouteProp<RootStackParamList, 'Health'>>().params;
  const vehicles = useVehicleStore((s) => s.vehicles);
  const activeId = useVehicleStore((s) => s.activeId);
  const status = useHealthStore((s) => s.status);
  const includeSimulated = useHealthStore((s) => s.includeSimulated);
  const load = useHealthStore((s) => s.load);
  const setIncludeSimulated = useHealthStore((s) => s.setIncludeSimulated);
  const clearCodeHistory = useHealthStore((s) => s.clearCodeHistory);
  const view = useHealthView();

  const wanted = params?.vehicleId ?? activeId ?? vehicles[0]?.id ?? null;
  useFocusEffect(
    useCallback(() => {
      if (wanted) void load(wanted);
    }, [wanted, load]),
  );

  if (!wanted || vehicles.length === 0) {
    return (
      <Screen>
        <EmptyState
          icon="garage"
          title="Add a vehicle first"
          message="Fault code history, maintenance and trends are kept for each vehicle."
          actionLabel="Open Garage"
          onAction={() => navigation.navigate('Tabs', { screen: 'Garage' })}
        />
      </Screen>
    );
  }
  if (status === 'error') {
    return (
      <Screen>
        <ErrorState title="Could not load" message="Motryx could not read this vehicle's saved data." actionLabel="Try again" onAction={() => void load(wanted)} />
      </Screen>
    );
  }
  if (status !== 'ready') {
    return (
      <Screen>
        <LoadingState label="Loading vehicle health" />
      </Screen>
    );
  }

  const { input, format, exportFormat, reads, records, stats, system } = view;
  const codes = codeSection(input.codes, format);
  const maintenance = maintenanceSection(input.records, input.due, input.odometer, format);
  const trends = trendSection(input.trends, format);
  const overdue = input.due.filter((d) => d.status === 'overdue').length;

  const share = (message: string, title: string) => {
    void Share.share({ message, title }).catch(() => Alert.alert('Could not share', 'Try again, or choose a different app.'));
  };

  const confirmClear = () =>
    Alert.alert(
      'Delete fault code history?',
      `Deletes the saved code readings for ${input.vehicleName}. Maintenance records and recorded sessions are not affected.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () => void clearCodeHistory().then((ok) => (ok ? undefined : Alert.alert('Could not delete', 'Try again.'))),
        },
      ],
    );

  return (
    <Screen scroll>
      {vehicles.length > 1 ? (
        <View style={styles.chips}>
          {vehicles.map((v) => (
            <Chip key={v.id} label={v.nickname} selected={v.id === wanted} onPress={() => navigation.setParams({ vehicleId: v.id })} />
          ))}
        </View>
      ) : (
        <Text variant="title">{input.vehicleName}</Text>
      )}
      <Chip
        label="Include simulator data"
        selected={includeSimulated}
        onPress={() => void setIncludeSimulated(!includeSimulated)}
      />
      {includeSimulated ? <Badge label="Simulator data is not from a real car" tone="warn" /> : null}

      <Text variant="title">{codes.title}</Text>
      <Card>
        {codes.lines.map((line) => (
          <Text key={line}>{line}</Text>
        ))}
        {reads.length > 0 ? <Button label="Delete fault code history" variant="destructive" onPress={confirmClear} /> : null}
      </Card>

      <Text variant="title">{maintenance.title}</Text>
      <Card>
        {overdue > 0 ? <Badge label={`${overdue} overdue`} tone="warn" /> : null}
        {maintenance.lines.map((line) => (
          <Text key={line}>{line}</Text>
        ))}
        <Button label="Maintenance records" variant="secondary" onPress={() => navigation.navigate('Maintenance', { vehicleId: wanted })} />
      </Card>

      <Text variant="title">{trends.title}</Text>
      <Card>
        {trends.lines.map((line) => (
          <Text key={line}>{line}</Text>
        ))}
        {input.trends.length > 0 ? (
          <Button label="View trends" variant="secondary" onPress={() => navigation.navigate('Trends', { vehicleId: wanted })} />
        ) : null}
      </Card>

      <Text variant="title">Please note</Text>
      <Card>
        {CAVEATS.map((line) => (
          <Text key={line} tone="secondary">
            {line}
          </Text>
        ))}
      </Card>

      <Text variant="title">Share</Text>
      <Card>
        <Text tone="secondary">
          Sharing hands the text to the app you pick. Motryx does not upload anything. The report is text; CSV files open in a spreadsheet.
        </Text>
        <Button label="Share report" onPress={() => share(renderReportText(input, format), `Motryx report: ${input.vehicleName}`)} />
        <Button
          label="Share fault codes (CSV)"
          variant="secondary"
          disabled={reads.length === 0}
          onPress={() => share(dtcCsv(reads, exportFormat), 'Fault code history')}
        />
        <Button
          label="Share maintenance (CSV)"
          variant="secondary"
          disabled={records.length === 0}
          onPress={() => share(maintenanceCsv(records, input.vehicleName), 'Maintenance records')}
        />
        <Button
          label="Share sensor averages (CSV)"
          variant="secondary"
          disabled={stats.length === 0}
          onPress={() => share(trendsCsv(stats, input.vehicleName, exportFormat, sensorUnit), 'Sensor averages per session')}
        />
        <Text variant="caption" tone="secondary">
          Sensor averages are in the sensor&apos;s own unit (°C, km/h, kPa). Distances in the maintenance file are in kilometres.{' '}
          {system === 'imperial' ? 'The report text uses your units.' : ''}
        </Text>
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({ chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm } });
