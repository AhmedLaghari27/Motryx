import React, { useState } from 'react';
import { Share, View } from 'react-native';
import { Button, Card, Text } from '@/components';
import {
  personalBest,
  qualityNote,
  resultSummary,
  type RunResult,
} from '@/core/performance/results';
import { CANCEL_TEXT, INVALID_TEXT } from '@/core/performance/copy';
import type { CancelReason, InvalidReason } from '@/core/performance/machine';
import { useRunHistoryStore } from '@/state/runHistory.store';
import { usePreferencesStore } from '@/state/preferences.store';
import { spacing } from '@/theme/tokens';

export function HistoryStatus() {
  const { error, pending, busy, retry, load } = useRunHistoryStore();
  return (
    <>
      {pending > 0 ? <Text tone="warn">{pending} run(s) waiting to save.</Text> : null}
      {error ? (
        <>
          <Text tone="error">{error}</Text>
          <Button
            label="Retry history"
            variant="secondary"
            onPress={() => {
              void retry().then(load);
            }}
          />
        </>
      ) : null}
      {busy ? <Text tone="secondary">Loading run history…</Text> : null}
    </>
  );
}
export function RunResults({
  result,
  allowDelete = false,
  onDeleted,
}: {
  result: RunResult;
  allowDelete?: boolean;
  onDeleted?: () => void;
}) {
  const runs = useRunHistoryStore((s) => s.runs);
  const units = usePreferencesStore((s) => s.prefs.unitSystem);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const r = result;
  const reason = r.reason
    ? ((r.status === 'cancelled'
        ? CANCEL_TEXT[r.reason as CancelReason]
        : INVALID_TEXT[r.reason as InvalidReason]) ?? r.reason)
    : null;
  const distance =
    r.distanceM === null ? null : units === 'imperial' ? r.distanceM / 0.3048 : r.distanceM;
  return (
    <View style={{ gap: spacing.lg }}>
      <Text variant="headline">{r.testLabel}</Text>
      <Text tone={r.status === 'completed' ? 'live' : 'warn'}>
        {r.status === 'completed'
          ? 'Run completed'
          : r.status === 'cancelled'
            ? 'Run cancelled'
            : 'Run invalid'}
      </Text>
      <Text tone="secondary">
        {r.vehicleName ?? 'Unknown vehicle'} · {new Date(r.createdAt).toLocaleString()}
      </Text>
      <Card>
        <Text variant="hero" numeric adjustsFontSizeToFit numberOfLines={1}>
          {r.status === 'completed' && r.elapsedMs !== null
            ? (r.elapsedMs / 1000).toFixed(1) + ' s'
            : '—'}
        </Text>
        {personalBest(r, runs) ? (
          <Text tone="live">Personal best · this vehicle and test</Text>
        ) : null}
        {reason ? <Text>{reason}</Text> : null}
        <Text>{qualityNote(r)}</Text>
        {r.vehicleId === null ? (
          <Text variant="caption" tone="secondary">
            Unknown vehicle: excluded from personal bests and ranked comparisons.
          </Text>
        ) : null}
        <Text>
          {distance === null
            ? 'Distance unavailable'
            : `${r.status === 'completed' ? 'Distance' : 'Partial distance'}: ${distance.toFixed(1)} ${units === 'imperial' ? 'ft' : 'm'}`}
        </Text>
        {r.status !== 'completed' && r.elapsedMs !== null ? (
          <Text>Partial time: {(r.elapsedMs / 1000).toFixed(1)} s · not a result</Text>
        ) : null}
      </Card>
      <Card>
        <Text variant="title">GPS quality</Text>
        <Text>
          {r.sampleCount} accepted fixes · {r.rejectedCount} rejected
        </Text>
        <Text>
          Lowest reported rate: {r.minRateHz === null ? 'Unknown' : r.minRateHz.toFixed(1) + ' Hz'}
        </Text>
        <Text>
          Worst reported accuracy:{' '}
          {r.worstAccuracyM === null ? 'Unknown' : r.worstAccuracyM.toFixed(0) + ' m'}
        </Text>
        <Text>Crossings interpolated: {r.interpolated ? 'Yes' : 'No'}</Text>
        <Text variant="caption" tone="secondary">
          Phone GPS · 1 km/h standing/braking threshold · no rollout. Motryx {r.appVersion}.
        </Text>
      </Card>
      {error ? <Text tone="error">{error}</Text> : null}
      <Button
        label="Share summary"
        variant="secondary"
        onPress={() => {
          void Share.share({ message: resultSummary(r) }).catch(() =>
            setError('Could not open sharing. Try again.'),
          );
        }}
      />
      {allowDelete ? (
        confirm ? (
          <Card>
            <Text>Delete this run permanently?</Text>
            <Button
              label="Delete run"
              variant="destructive"
              loading={busy}
              onPress={() => {
                setBusy(true);
                void useRunHistoryStore
                  .getState()
                  .remove(r.id)
                  .then((ok) => {
                    setBusy(false);
                    if (ok) onDeleted?.();
                    else setError('Could not delete the run. Try again.');
                  });
              }}
            />
            <Button
              label="Keep run"
              variant="secondary"
              disabled={busy}
              onPress={() => setConfirm(false)}
            />
          </Card>
        ) : (
          <Button label="Delete run…" variant="ghost" onPress={() => setConfirm(true)} />
        )
      ) : null}
    </View>
  );
}
