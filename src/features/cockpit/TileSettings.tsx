import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Chip, IconButton, Text } from '@/components';
import type { Page, TileStyle } from '@/core/dashboard/model';
import { useDashboardStore } from '@/state/dashboard.store';
import { useTheme } from '@/theme/ThemeProvider';
import { spacing } from '@/theme/tokens';
import type { UnitSystem } from '@/utils/units';
import type { CockpitTile } from './layout';
import { RangeEditor } from './RangeEditor';

const STYLES: { value: TileStyle; label: string }[] = [
  { value: 'tile', label: 'Number' },
  { value: 'gauge', label: 'Gauge' },
  { value: 'bar', label: 'Bar' },
];

type Props = { tile: CockpitTile; otherPages: Page[]; system: UnitSystem };

/** Everything for one sensor: how it looks, how wide, its range, where it sits, and removing it. */
export function TileSettings({ tile, otherPages, system }: Props) {
  const { colors } = useTheme();
  const { sensor, wide, style } = tile;
  const setTile = useDashboardStore((s) => s.setTile);
  const moveTile = useDashboardStore((s) => s.moveTile);
  const moveTileToPage = useDashboardStore((s) => s.moveTileToPage);
  const remove = useDashboardStore((s) => s.toggleSensor);
  const [rangeOpen, setRangeOpen] = useState(false);

  return (
    <View style={[styles.row, { borderBottomColor: colors.border }]}>
      <Text numberOfLines={2}>{sensor.label}</Text>

      <View style={styles.actions}>
        {STYLES.map((s) => (
          <Chip
            key={s.value}
            label={`${s.label}`}
            selected={style === s.value}
            onPress={() => setTile(sensor.id, { style: s.value })}
          />
        ))}
      </View>

      <View style={styles.actions}>
        <Chip
          label={wide ? 'Wide' : 'Normal width'}
          selected={wide}
          onPress={() => setTile(sensor.id, { size: wide ? 'normal' : 'wide' })}
        />
        {style !== 'tile' ? (
          <Chip label="Range" selected={rangeOpen} onPress={() => setRangeOpen((v) => !v)} />
        ) : null}
        <View style={styles.spacer} />
        <IconButton icon="up" label={`Move ${sensor.label} earlier`} onPress={() => moveTile(sensor.id, -1)} />
        <IconButton icon="down" label={`Move ${sensor.label} later`} onPress={() => moveTile(sensor.id, 1)} />
        <IconButton icon="close" label={`Remove ${sensor.label} from this page`} onPress={() => remove(sensor.id)} />
      </View>

      {otherPages.length > 0 ? (
        <View style={styles.actions}>
          <Text variant="caption" tone="secondary">
            Move to
          </Text>
          {otherPages.map((p) => (
            <Chip
              key={p.id}
              label={p.name}
              accessibilityLabel={`Move ${sensor.label} to ${p.name}`}
              selected={false}
              onPress={() => moveTileToPage(sensor.id, p.id)}
            />
          ))}
        </View>
      ) : null}

      {rangeOpen && style !== 'tile' ? (
        <RangeEditor
          tile={tile}
          system={system}
          onSave={(range) => {
            setTile(sensor.id, { range });
            if (range) setRangeOpen(false);
          }}
          onClose={() => setRangeOpen(false)}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { paddingVertical: spacing.md, gap: spacing.sm, borderBottomWidth: StyleSheet.hairlineWidth },
  actions: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: spacing.xs },
  spacer: { flex: 1 },
});
