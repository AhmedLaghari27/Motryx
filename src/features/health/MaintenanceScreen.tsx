import React, { useCallback } from 'react';
import { StyleSheet, View } from 'react-native';
import { useFocusEffect, useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RootStackParamList } from '@/app/routes';
import { Badge, Button, Card, EmptyState, ErrorState, LoadingState, Screen, Text } from '@/components';
import { kindLabel, type DueItem } from '@/core/health/maintenance';
import type { MaintenanceRecord } from '@/core/health/types';
import { useHealthStore } from '@/state/health.store';
import { spacing } from '@/theme/tokens';
import { distanceText } from './format';
import { useHealthView } from './useHealthView';

/** Words for a reminder, from the person's own dates and the last odometer they entered. */
export function dueText(item: DueItem, system: 'metric' | 'imperial'): string {
  const parts: string[] = [];
  if (item.byDate) {
    const d = item.byDate;
    parts.push(d.daysLeft < 0 ? `was due ${d.dueOn}` : d.daysLeft === 0 ? 'due today' : `due ${d.dueOn}`);
  }
  if (item.byDistance) parts.push(`at ${distanceText(item.byDistance.dueKm, system)}`);
  else if (item.record.nextDueKm !== null) parts.push(`at ${distanceText(item.record.nextDueKm, system)} (no odometer entered to compare)`);
  return parts.join(', ');
}

export function MaintenanceScreen() {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { vehicleId } = useRoute<RouteProp<RootStackParamList, 'Maintenance'>>().params;
  const status = useHealthStore((s) => s.status);
  const load = useHealthStore((s) => s.load);
  const { input, system } = useHealthView();

  useFocusEffect(
    useCallback(() => {
      void load(vehicleId);
    }, [vehicleId, load]),
  );

  if (status === 'error') return <Screen><ErrorState title="Could not load maintenance" message="Try reading the saved records again." actionLabel="Try again" onAction={() => void load(vehicleId)} /></Screen>;

  if (status !== 'ready') {
    return (
      <Screen>
        <LoadingState label="Loading maintenance records" />
      </Screen>
    );
  }

  const open = (r: MaintenanceRecord) => navigation.navigate('MaintenanceForm', { vehicleId, recordId: r.id });
  const upcoming = input.due.filter((d) => d.status !== 'later');
  const add = <Button label="Add maintenance record" onPress={() => navigation.navigate('MaintenanceForm', { vehicleId })} />;

  if (input.records.length === 0) {
    return (
      <Screen>
        <EmptyState
          icon="garage"
          title="No maintenance records yet"
          message="Write down work you have done, like an oil change, with the date and odometer. You can add a reminder for the next one."
        />
        {add}
      </Screen>
    );
  }

  return (
    <Screen scroll>
      {add}
      <Text tone="secondary">
        {input.odometer
          ? `Last odometer you entered: ${distanceText(input.odometer.km, system)} on ${input.odometer.on}. Motryx does not read the odometer, so distance reminders use this number.`
          : 'No odometer entered yet, so distance reminders cannot be compared.'}
      </Text>

      {upcoming.length > 0 ? (
        <>
          <Text variant="title">Reminders</Text>
          {upcoming.map((item) => (
            <Card key={item.record.id}>
              <View style={styles.header}>
                <Text variant="title" style={styles.flex}>
                  {item.record.title}
                </Text>
                <Badge label={item.status === 'overdue' ? 'Overdue' : 'Coming up'} tone={item.status === 'overdue' ? 'warn' : 'neutral'} />
              </View>
              <Text tone="secondary">{dueText(item, system)}</Text>
            </Card>
          ))}
        </>
      ) : null}

      <Text variant="title">Records</Text>
      {input.records.map((r) => (
        <Card key={r.id}>
          <Text variant="title">{r.title}</Text>
          <Text tone="secondary">
            {kindLabel(r.kind)} · {r.doneOn}
            {r.odometerKm !== null ? ` · ${distanceText(r.odometerKm, system)}` : ''}
          </Text>
          {r.notes ? <Text>{r.notes}</Text> : null}
          <Button label="Edit" variant="ghost" accessibilityLabel={`Edit ${r.title}, ${r.doneOn}`} onPress={() => open(r)} />
        </Card>
      ))}
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  flex: { flex: 1 },
});
