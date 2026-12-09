import React, { useEffect, useState } from 'react';
import { FlatList, ScrollView, View } from 'react-native';
import { Button, Card, Text } from '@/components';
import { comparable, personalBest, type RunResult } from '@/core/performance/results';
import { useRunHistoryStore } from '@/state/runHistory.store';
import { useVehicleStore } from '@/state/vehicle.store';
import { spacing } from '@/theme/tokens';
import { HistoryStatus, RunResults } from './RunResults';

export function RunHistory({ onBack }: { onBack: () => void }) {
  const { runs, load } = useRunHistoryStore();
  const activeId = useVehicleStore((s) => s.activeId);
  const [currentOnly, setCurrentOnly] = useState(false);
  const [test, setTest] = useState<string | null>(null);
  const [detail, setDetail] = useState<string | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [comparing, setComparing] = useState(false);
  useEffect(() => {
    void load();
  }, [load]);
  const shown = runs.filter(
    (r) => (!currentOnly || r.vehicleId === activeId) && (!test || r.testId === test),
  );
  const pair = selected
    .map((id) => runs.find((r) => r.id === id))
    .filter((r): r is RunResult => !!r);
  const opened = runs.find((r) => r.id === detail);
  const gap = { gap: spacing.md };
  if (opened)
    return (
      <ScrollView contentContainerStyle={gap}>
        <Button label="Back to history" variant="secondary" onPress={() => setDetail(null)} />
        <HistoryStatus />
        <RunResults
          key={opened.id}
          result={opened}
          allowDelete
          onDeleted={() => {
            setDetail(null);
            setSelected(selected.filter((id) => id !== opened.id));
          }}
        />
      </ScrollView>
    );
  if (comparing && pair.length === 2) {
    const a = pair[0]!;
    const b = pair[1]!;
    const canCompare = comparable(a, b);
    return (
      <ScrollView contentContainerStyle={gap}>
        <Button label="Back to history" variant="secondary" onPress={() => setComparing(false)} />
        <Text variant="headline">Compare runs</Text>
        <Text>
          {canCompare
            ? `Run B minus A: ${((b.elapsedMs! - a.elapsedMs!) / 1000).toFixed(1)} s. Negative means B was quicker.`
            : 'Not directly comparable. Test, known vehicle and timing method must match; both runs must be completed with good quality.'}
        </Text>
        <Text tone="secondary">
          Weather, road slope and surface were not measured. Even matching GPS quality does not
          prove matching conditions.
        </Text>
        <Card>
          <View style={{ flexDirection: 'row', gap: spacing.md }}>
            {pair.map((r, i) => (
              <View key={r.id} style={{ flex: 1, gap: spacing.sm }}>
                <Text variant="title">Run {i === 0 ? 'A' : 'B'}</Text>
                <Text>{r.vehicleName ?? 'Unknown vehicle'}</Text>
                <Text numeric>
                  {r.status === 'completed' && r.elapsedMs !== null
                    ? (r.elapsedMs / 1000).toFixed(1) + ' s'
                    : 'No valid time'}
                </Text>
                <Text variant="caption">
                  {r.status} · {r.coarse ? 'Coarse' : 'GPS estimate'}
                </Text>
                <Text variant="caption">{r.minRateHz?.toFixed(1) ?? 'Unknown'} Hz</Text>
                <Text variant="caption">
                  {r.worstAccuracyM?.toFixed(0) ?? 'Unknown'} m accuracy
                </Text>
              </View>
            ))}
          </View>
        </Card>
        {pair.map((r, i) => (
          <Card key={r.id}>
            <Text variant="title">Run {i === 0 ? 'A' : 'B'}</Text>
            <RunResults result={r} />
          </Card>
        ))}
      </ScrollView>
    );
  }
  return (
    <View style={{ flex: 1, ...gap }}>
      <Button label="Back to performance tests" variant="secondary" onPress={onBack} />
      <FlatList
        data={shown}
        keyExtractor={(r) => r.id}
        contentContainerStyle={gap}
        ListHeaderComponent={
          <View style={gap}>
            <Text variant="headline">Run history</Text>
            <HistoryStatus />
            <Button
              label={currentOnly ? 'Showing current vehicle' : 'Showing all vehicles'}
              disabled={!activeId}
              variant="secondary"
              onPress={() => setCurrentOnly(!currentOnly)}
            />
            <ScrollView horizontal contentContainerStyle={{ gap: spacing.sm }}>
              <Button
                label={test === null ? 'All tests ✓' : 'All tests'}
                variant="secondary"
                onPress={() => setTest(null)}
              />
              {[...new Map(runs.map((r) => [r.testId, r.testLabel])).entries()].map(
                ([id, label]) => (
                  <Button
                    key={id}
                    label={test === id ? label + ' ✓' : label}
                    variant="secondary"
                    onPress={() => setTest(id)}
                  />
                ),
              )}
            </ScrollView>
            <Button
              label={`Compare selected (${pair.length}/2)`}
              disabled={pair.length !== 2}
              onPress={() => setComparing(true)}
            />
          </View>
        }
        ListEmptyComponent={
          <Text tone="secondary">No runs here yet. Choose a test to record your first run.</Text>
        }
        renderItem={({ item: r }) => (
          <Card>
            <Text variant="title">{r.testLabel}</Text>
            <Text>
              {r.status === 'completed' && r.elapsedMs !== null
                ? (r.elapsedMs / 1000).toFixed(1) + ' s'
                : r.status === 'cancelled'
                  ? 'Cancelled'
                  : 'Invalid'}
            </Text>
            <Text variant="caption" tone="secondary">
              {r.vehicleName ?? 'Unknown vehicle'} · {new Date(r.createdAt).toLocaleString()}
            </Text>
            <Text tone={r.status === 'completed' && !r.coarse ? 'live' : 'warn'}>
              {personalBest(r, runs)
                ? 'Personal best'
                : r.status !== 'completed'
                  ? 'No valid result'
                  : r.coarse || r.rejectedCount > 0
                    ? 'Coarse GPS estimate'
                    : 'GPS estimate'}
            </Text>
            <Button
              label="View result"
              accessibilityLabel={`View ${r.testLabel} ${new Date(r.createdAt).toLocaleString()}`}
              variant="secondary"
              onPress={() => setDetail(r.id)}
            />
            <Button
              label={selected.includes(r.id) ? 'Remove from comparison' : 'Select for comparison'}
              disabled={!selected.includes(r.id) && selected.length === 2}
              variant="ghost"
              onPress={() =>
                setSelected(
                  selected.includes(r.id)
                    ? selected.filter((id) => id !== r.id)
                    : [...selected, r.id],
                )
              }
            />
          </Card>
        )}
      />
    </View>
  );
}
