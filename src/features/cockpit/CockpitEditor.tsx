import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Chip, IconButton, Text } from '@/components';
import { usePreferencesStore } from '@/state/preferences.store';
import { useTheme } from '@/theme/ThemeProvider';
import { spacing } from '@/theme/tokens';
import type { CockpitTile } from './layout';

/** Arrange the cockpit as a list: every action is a button, so no dragging is needed. */
export function CockpitEditor({ tiles }: { tiles: CockpitTile[] }) {
  const { colors } = useTheme();
  const moveDashboard = usePreferencesStore((s) => s.moveDashboard);
  const toggleWide = usePreferencesStore((s) => s.toggleWide);
  const toggleDashboard = usePreferencesStore((s) => s.toggleDashboard);

  return (
    <View>
      {tiles.map(({ sensor, wide }) => (
        <View key={sensor.id} style={[styles.row, { borderBottomColor: colors.border }]}>
          <Text numberOfLines={2}>{sensor.label}</Text>
          <View style={styles.actions}>
            <Chip label={wide ? 'Wide' : 'Normal'} selected={wide} onPress={() => toggleWide(sensor.id)} />
            <View style={styles.spacer} />
            <IconButton icon="up" label={`Move ${sensor.label} earlier`} onPress={() => moveDashboard(sensor.id, -1)} />
            <IconButton icon="down" label={`Move ${sensor.label} later`} onPress={() => moveDashboard(sensor.id, 1)} />
            <IconButton
              icon="close"
              label={`Remove ${sensor.label} from cockpit`}
              onPress={() => toggleDashboard(sensor.id)}
            />
          </View>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { paddingVertical: spacing.sm, gap: spacing.xs, borderBottomWidth: StyleSheet.hairlineWidth },
  actions: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  spacer: { flex: 1 },
});
