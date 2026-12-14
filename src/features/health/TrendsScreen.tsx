import React, { useCallback, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useFocusEffect, useRoute, type RouteProp } from '@react-navigation/native';
import type { RootStackParamList } from '@/app/routes';
import { Card, Chip, EmptyState, ErrorState, LoadingState, Screen, Text } from '@/components';
import { TREND_NOTE, trendLine } from '@/core/health/report';
import { useHealthStore } from '@/state/health.store';
import { spacing } from '@/theme/tokens';
import { TrendChart } from './TrendChart';
import { useHealthView } from './useHealthView';

/** Session averages for one sensor over time, drawn plainly with the numbers beside them. */
export function TrendsScreen() {
  const { vehicleId } = useRoute<RouteProp<RootStackParamList, 'Trends'>>().params;
  const status = useHealthStore((s) => s.status);
  const load = useHealthStore((s) => s.load);
  const { input, format } = useHealthView();
  const [chosen, setChosen] = useState<string | null>(null);

  useFocusEffect(
    useCallback(() => {
      void load(vehicleId);
    }, [vehicleId, load]),
  );

  if (status === 'error') return <Screen><ErrorState title="Could not load trends" message="Try reading the saved sessions again." actionLabel="Try again" onAction={() => void load(vehicleId)} /></Screen>;

  if (status !== 'ready') {
    return (
      <Screen>
        <LoadingState label="Loading trends" />
      </Screen>
    );
  }
  if (input.trends.length === 0) {
    return (
      <Screen>
        <EmptyState
          icon="live"
          title="No trends yet"
          message="Record at least two sessions with the same sensor on the Cockpit. Sessions with very little data are left out."
        />
      </Screen>
    );
  }

  const trend = input.trends.find((t) => t.sensorId === chosen) ?? input.trends[0]!;
  const label = format.sensorLabel(trend.sensorId);
  const first = trend.points[0]!;
  const last = trend.points[trend.points.length - 1]!;
  const avgs = trend.points.map((p) => p.avg);
  const chartLabel = `${label}, average per session, ${trend.points.length} sessions from ${format.date(first.startedAt)} to ${format.date(last.startedAt)}. Lowest ${format.sensorValue(trend.sensorId, Math.min(...avgs))}, highest ${format.sensorValue(trend.sensorId, Math.max(...avgs))}.`;

  return (
    <Screen scroll>
      <View style={styles.chips}>
        {input.trends.map((t) => (
          <Chip key={t.sensorId} label={format.sensorLabel(t.sensorId)} selected={t.sensorId === trend.sensorId} onPress={() => setChosen(t.sensorId)} />
        ))}
      </View>

      <Card>
        <Text variant="title">{label}</Text>
        <TrendChart
          points={trend.points.map((p) => ({ x: p.startedAt, y: p.avg }))}
          low={format.sensorValue(trend.sensorId, Math.min(...avgs))}
          high={format.sensorValue(trend.sensorId, Math.max(...avgs))}
          first={format.date(first.startedAt)}
          last={format.date(last.startedAt)}
          label={chartLabel}
        />
        <Text>{trendLine(trend, format)}</Text>
        <Text variant="caption" tone="secondary">
          {TREND_NOTE}
        </Text>
      </Card>

      <Text variant="title">Sessions</Text>
      {[...trend.points].reverse().map((p) => (
        <Card key={p.sessionId}>
          <Text variant="label">{format.date(p.startedAt)}</Text>
          <Text>
            Average {format.sensorValue(trend.sensorId, p.avg)}, from {format.sensorValue(trend.sensorId, p.min)} to {format.sensorValue(trend.sensorId, p.max)}
          </Text>
          <Text variant="caption" tone="secondary">
            {p.count} readings
          </Text>
        </Card>
      ))}
    </Screen>
  );
}

const styles = StyleSheet.create({ chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm } });
