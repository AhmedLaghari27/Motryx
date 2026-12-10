import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Button, Text, TextField } from '@/components';
import { defaultRange, displayUnit, fromDisplayValue, parseNumber, resolveRange, toDisplayValue } from '@/core/dashboard/gaugeRange';
import { validRange, type TileRange } from '@/core/dashboard/model';
import type { SensorDef } from '@/core/obd/pid-registry/registry';
import { spacing } from '@/theme/tokens';
import { formatNumber, type UnitSystem } from '@/utils/units';
import type { CockpitTile } from './layout';

type Props = {
  tile: CockpitTile;
  system: UnitSystem;
  /** Called with a range in the sensor's own unit, or null to go back to the default */
  onSave: (range: TileRange | null) => void;
  onClose: () => void;
};

const shown = (sensor: SensorDef, value: number, system: UnitSystem) =>
  formatNumber(toDisplayValue(sensor.unit, value, system), 1).replace(/\.0$/, '');

/** Gauge range, typed in the units the person sees. It is only the dial's scale, not a limit or alarm. */
export function RangeEditor({ tile, system, onSave, onClose }: Props) {
  const { sensor } = tile;
  const current = resolveRange(sensor, tile.config);
  const [min, setMin] = useState(shown(sensor, current.min, system));
  const [max, setMax] = useState(shown(sensor, current.max, system));
  const [error, setError] = useState<string | null>(null);
  const unit = displayUnit(sensor.unit, system);

  const save = () => {
    const lo = parseNumber(min);
    const hi = parseNumber(max);
    if (lo === null || hi === null) return setError('Enter plain numbers, like 0 and 8000.');
    const range = { min: fromDisplayValue(sensor.unit, lo, system), max: fromDisplayValue(sensor.unit, hi, system) };
    if (!validRange(range)) return setError('The top of the range must be above the bottom.');
    onSave(range);
  };

  const reset = () => {
    const d = defaultRange(sensor);
    setMin(shown(sensor, d.min, system));
    setMax(shown(sensor, d.max, system));
    setError(null);
    onSave(null);
  };

  return (
    <View style={styles.wrap}>
      <Text variant="caption" tone="secondary">
        The scale the dial or bar is drawn on, in {unit}. It does not set a limit or an alarm.
      </Text>
      <View style={styles.fields}>
        <View style={styles.field}>
          <TextField label={`${sensor.label} bottom (${unit})`} value={min} onChangeText={setMin} keyboardType="numbers-and-punctuation" />
        </View>
        <View style={styles.field}>
          <TextField label={`${sensor.label} top (${unit})`} value={max} onChangeText={setMax} keyboardType="numbers-and-punctuation" error={error} />
        </View>
      </View>
      <View style={styles.buttons}>
        <Button label="Save range" onPress={save} />
        <Button label="Use default" variant="secondary" onPress={reset} />
        <Button label="Close" variant="ghost" onPress={onClose} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: spacing.sm },
  fields: { flexDirection: 'row', gap: spacing.sm },
  field: { flex: 1 },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
});
