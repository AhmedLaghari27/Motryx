import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Button, TextField } from '@/components';
import { LIMITS } from '@/core/dashboard/model';
import { spacing } from '@/theme/tokens';

type Props = { label: string; initial: string; saveLabel: string; onSave: (name: string) => void; onCancel: () => void };

/** A small inline form for naming a layout or a page. */
export function NameEditor({ label, initial, saveLabel, onSave, onCancel }: Props) {
  const [name, setName] = useState(initial);
  return (
    <View style={styles.wrap}>
      <TextField
        label={label}
        value={name}
        onChangeText={setName}
        maxLength={LIMITS.nameLength}
        autoFocus
        returnKeyType="done"
        onSubmitEditing={() => onSave(name)}
      />
      <View style={styles.buttons}>
        <Button label={saveLabel} onPress={() => onSave(name)} disabled={name.trim().length === 0} />
        <Button label="Cancel" variant="ghost" onPress={onCancel} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: spacing.sm },
  buttons: { flexDirection: 'row', gap: spacing.sm },
});
