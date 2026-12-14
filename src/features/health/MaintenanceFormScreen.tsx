import { useMounted } from '@/utils/useMounted';
import React, { useState } from 'react';
import { Alert, StyleSheet, View } from 'react-native';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RootStackParamList } from '@/app/routes';
import { Button, Chip, ErrorState, Screen, Text, TextField } from '@/components';
import { kindLabel, MAINTENANCE_KINDS, todayISO, validateMaintenance, type MaintenanceErrors } from '@/core/health/maintenance';
import { parseNumber } from '@/core/dashboard/gaugeRange';
import type { MaintenanceKind } from '@/core/health/types';
import { useHealthStore } from '@/state/health.store';
import { usePreferencesStore } from '@/state/preferences.store';
import { spacing } from '@/theme/tokens';
import { displayToKm, distanceUnit, kmToDisplay } from './format';

const shown = (km: number | null, system: 'metric' | 'imperial') => (km === null ? '' : String(Math.round(kmToDisplay(km, system))));

/** Reads an optional distance typed in the person's units. Empty means none; junk is flagged. */
function readDistance(text: string, system: 'metric' | 'imperial'): { km: number | null; bad: boolean } {
  if (text.trim() === '') return { km: null, bad: false };
  const n = parseNumber(text);
  return n === null ? { km: null, bad: true } : { km: displayToKm(n, system), bad: false };
}

export function MaintenanceFormScreen() {
  const isMounted = useMounted();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { recordId, vehicleId } = useRoute<RouteProp<RootStackParamList, 'MaintenanceForm'>>().params;
  const system = usePreferencesStore((s) => s.prefs.unitSystem);
  const records = useHealthStore((s) => s.records);
  const saveRecord = useHealthStore((s) => s.saveRecord);
  const removeRecord = useHealthStore((s) => s.removeRecord);
  const existing = recordId ? (records.find((r) => r.id === recordId) ?? null) : null;

  // Snapshot at open, so the form does not blink to "not found" while a delete is finishing.
  const [kind, setKind] = useState<MaintenanceKind>(existing?.kind ?? 'oil');
  // Until the person types their own name, it follows the type they pick.
  const [typedTitle, setTypedTitle] = useState<string | null>(existing?.title ?? null);
  const title = typedTitle ?? kindLabel(kind);
  const [doneOn, setDoneOn] = useState(() => existing?.doneOn ?? todayISO(Date.now()));
  const [odometer, setOdometer] = useState(shown(existing?.odometerKm ?? null, system));
  const [notes, setNotes] = useState(existing?.notes ?? '');
  const [nextDueOn, setNextDueOn] = useState(existing?.nextDueOn ?? '');
  const [nextDueKm, setNextDueKm] = useState(shown(existing?.nextDueKm ?? null, system));
  const [errors, setErrors] = useState<MaintenanceErrors>({});
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  if (recordId && !existing) {
    return (
      <Screen>
        <ErrorState title="Record not found" message="It may have been deleted." actionLabel="Go back" onAction={() => navigation.goBack()} />
      </Screen>
    );
  }

  const submit = async () => {
    const odo = existing && odometer === shown(existing.odometerKm, system)
      ? { km: existing.odometerKm, bad: false } : readDistance(odometer, system);
    const next = existing && nextDueKm === shown(existing.nextDueKm, system)
      ? { km: existing.nextDueKm, bad: false } : readDistance(nextDueKm, system);
    const found = validateMaintenance(
      { kind, title, doneOn, odometerKm: odo.km, notes, nextDueOn: nextDueOn.trim(), nextDueKm: next.km },
      todayISO(Date.now()),
    );
    if (odo.bad) found.odometerKm = 'Enter a plain number, like 85000.';
    if (next.bad) found.nextDueKm = 'Enter a plain number, like 90000.';
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    setSaving(true);
    const result = await saveRecord(
      { kind, title, doneOn, odometerKm: odo.km, notes, nextDueOn: nextDueOn.trim(), nextDueKm: next.km },
      existing ?? undefined,
      vehicleId,
    );
    if (!isMounted()) return;
    setSaving(false);
    if (result.ok) navigation.goBack();
    else setSaveError(result.message);
  };

  const confirmDelete = () => {
    if (!existing) return;
    Alert.alert('Delete this record?', 'It will be removed from this phone. This cannot be undone.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () =>
          void removeRecord(existing.id).then((ok) => (isMounted() ? (ok ? navigation.goBack() : setSaveError('Could not delete. Try again.')) : undefined)),
      },
    ]);
  };

  const unit = distanceUnit(system);
  return (
    <Screen scroll>
      <Text variant="label" tone="secondary">
        Type of work
      </Text>
      <View style={styles.chips}>
        {MAINTENANCE_KINDS.map((k) => (
          <Chip key={k.kind} label={k.label} selected={kind === k.kind} onPress={() => setKind(k.kind)} />
        ))}
      </View>

      <TextField
        label="Name"
        value={title}
        onChangeText={setTypedTitle}
        error={errors.title}
        maxLength={40}
      />
      <TextField
        label="Date done (YYYY-MM-DD)"
        value={doneOn}
        onChangeText={setDoneOn}
        error={errors.doneOn}
        keyboardType="numbers-and-punctuation"
        autoCorrect={false}
      />
      <Button label="Use today" variant="ghost" onPress={() => setDoneOn(todayISO(Date.now()))} />
      <TextField
        label={`Odometer (${unit}), optional`}
        value={odometer}
        onChangeText={setOdometer}
        error={errors.odometerKm}
        keyboardType="numbers-and-punctuation"
        helper="Type what your dashboard showed. Motryx does not read it from the car."
      />
      <TextField label="Notes, optional" value={notes} onChangeText={setNotes} error={errors.notes} multiline maxLength={300} />

      <Text variant="title">Reminder for next time</Text>
      <Text tone="secondary">Optional. Motryx shows it in this app. It does not send notifications.</Text>
      <TextField
        label="Next due date (YYYY-MM-DD)"
        value={nextDueOn}
        onChangeText={setNextDueOn}
        error={errors.nextDueOn}
        keyboardType="numbers-and-punctuation"
        autoCorrect={false}
      />
      <TextField
        label={`Next due at (${unit})`}
        value={nextDueKm}
        onChangeText={setNextDueKm}
        error={errors.nextDueKm}
        keyboardType="numbers-and-punctuation"
      />

      {saveError ? <Text tone="error">{saveError}</Text> : null}
      <Button label={existing ? 'Save changes' : 'Save record'} loading={saving} onPress={() => void submit()} />
      {existing ? <Button label="Delete record" variant="destructive" onPress={confirmDelete} /> : null}
    </Screen>
  );
}

const styles = StyleSheet.create({ chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm } });
