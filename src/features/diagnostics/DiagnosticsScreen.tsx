import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RootStackParamList } from '@/app/routes';
import { Badge, Button, Card, Chip, EmptyState, LoadingState, Screen, Text } from '@/components';
import { describeDtc } from '@/core/obd/diagnostics/descriptions';
import type { Dtc } from '@/core/obd/diagnostics/dtc';
import type { Answer, ClearResult, DiagnosticReport } from '@/core/obd/diagnostics/session';
import { useConnectionStore } from '@/state/connection.store';
import { useDiagnosticsStore } from '@/state/diagnostics.store';
import { useHealthStore, type CodeSave } from '@/state/health.store';
import { usePreferencesStore } from '@/state/preferences.store';
import { spacing } from '@/theme/tokens';
import { convertForDisplay, formatNumber } from '@/utils/units';
import { ClearCodesCard } from './ClearCodesCard';

type Tab = 'stored' | 'pending' | 'permanent';

const TABS: { id: Tab; label: string; meaning: string }[] = [
  { id: 'stored', label: 'Stored', meaning: 'Confirmed faults.' },
  { id: 'pending', label: 'Pending', meaning: 'Seen recently but not yet confirmed.' },
  { id: 'permanent', label: 'Permanent', meaning: 'Cannot be cleared by a scan tool. The car removes them itself.' },
];

const CLEAR_TEXT: Record<ClearResult, string> = {
  cleared: 'The car accepted the clear request.',
  partly: 'Some control units cleared their codes and others refused.',
  refused: 'The car refused. Turn the ignition on with the engine off, then try again.',
  failed: 'The clear request got no clear answer. Check the codes below.',
};

/** Words for a request that gave no list. Silence is never shown as "no codes". */
export function unavailableText(status: 'unsupported' | 'no-answer' | 'error'): string {
  if (status === 'unsupported') return 'This car does not support this request.';
  if (status === 'no-answer') return 'The car did not answer. This does not mean there are no codes.';
  return 'The reply was incomplete or unreadable. Read again.';
}

export function DiagnosticsScreen() {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const connected = useConnectionStore((s) => s.state === 'connected');
  const simulated = useConnectionStore((s) => s.target?.simulated === true);
  const { busy, report, readAt, clearResult, problem, read } = useDiagnosticsStore();

  if (!connected) {
    return (
      <Screen>
        {problem ? <Text tone="error">{problem}</Text> : null}
        <EmptyState
          icon="diagnostics"
          title="Connect to read fault codes"
          message="Once connected, Motryx shows the codes your vehicle reports."
          actionLabel="Connect adapter"
          onAction={() => navigation.navigate('Connection')}
        />
      </Screen>
    );
  }

  if (busy) {
    return (
      <Screen>
        <LoadingState
          label={busy === 'clearing' ? 'Clearing codes' : 'Reading codes'}
          message={`${busy === 'clearing' ? 'Clearing codes' : 'Reading codes'}… Live values pause meanwhile.`}
        />
      </Screen>
    );
  }

  return (
    <Screen scroll>
      {simulated ? <Badge label="Simulated adapter · not real car data" tone="warn" /> : null}
      {problem ? <Text tone="error">{problem}</Text> : null}
      {clearResult ? <Text tone={clearResult === 'cleared' ? 'live' : 'warn'}>{CLEAR_TEXT[clearResult]}</Text> : null}
      {report && readAt !== null ? (
        <Report report={report} readAt={readAt} />
      ) : (
        <Text tone="secondary">Turn the ignition on, then read the codes.</Text>
      )}
      <Button label={report ? 'Read again' : 'Read codes'} onPress={() => void read()} />
      {report ? <ClearCodesCard /> : null}
    </Screen>
  );
}

const HISTORY_TEXT: Record<Exclude<CodeSave, null>, { text: string; warn: boolean }> = {
  saved: { text: "Saved to this vehicle's fault code history.", warn: false },
  failed: { text: 'Could not save this reading to the history.', warn: true },
  off: { text: 'Fault code history is off in Settings, so this reading was not kept.', warn: false },
  'no-vehicle': { text: 'Add a vehicle in Garage to keep a fault code history.', warn: false },
};

/** Says whether this reading was kept, so nothing is saved without the person being able to see it. */
function HistoryNote() {
  const codeSave = useHealthStore((s) => s.codeSave);
  if (!codeSave) return null;
  const { text, warn } = HISTORY_TEXT[codeSave];
  return (
    <Text variant="caption" tone={warn ? 'warn' : 'secondary'}>
      {text}
    </Text>
  );
}

function Report({ report, readAt }: { report: DiagnosticReport; readAt: number }) {
  const [tab, setTab] = useState<Tab>('stored');
  const system = usePreferencesStore((s) => s.prefs.unitSystem);
  const { readiness, freeze } = report;
  const selected = TABS.find((t) => t.id === tab) ?? TABS[0]!;
  const count = (a: Answer<Dtc[]>) => (a.status === 'ok' ? String(a.value.length) : '?');
  const codes = report[tab];

  return (
    <>
      <Card>
        {readiness.status === 'ok' ? (
          <>
            <Text variant="title" tone={readiness.value.mil ? 'warn' : 'primary'}>
              Check-engine light: {readiness.value.mil ? 'On' : 'Off'}
            </Text>
            <Text tone="secondary">Confirmed codes reported: {readiness.value.dtcCount}</Text>
          </>
        ) : (
          <Text tone="secondary">Warning light status: {unavailableText(readiness.status)}</Text>
        )}
        <Text variant="caption" tone="secondary">
          Read at {new Date(readAt).toLocaleTimeString()}
        </Text>
        <HistoryNote />
      </Card>

      <View style={styles.chips}>
        {TABS.map((t) => (
          <Chip key={t.id} label={`${t.label} (${count(report[t.id])})`} selected={tab === t.id} onPress={() => setTab(t.id)} />
        ))}
      </View>
      <Text variant="caption" tone="secondary">
        {selected.meaning}
      </Text>

      {codes.status !== 'ok' ? (
        <Text tone="warn">{unavailableText(codes.status)}</Text>
      ) : codes.value.length === 0 ? (
        <Text tone="secondary">The car reports no {selected.label.toLowerCase()} codes.</Text>
      ) : (
        codes.value.map((dtc) => (
          <Card key={`${dtc.ecu}-${dtc.code}`}>
            <Text variant="title" numeric selectable>
              {dtc.code}
            </Text>
            <Text>{describeDtc(dtc.code)}</Text>
            <Text variant="caption" tone="secondary">
              Control unit {dtc.ecu}
            </Text>
          </Card>
        ))
      )}
      {codes.status === 'ok' && codes.value.length > 0 ? (
        <Text variant="caption" tone="secondary">
          A code points to where to look. It does not prove which part has failed.
        </Text>
      ) : null}

      <Text variant="title">Freeze frame</Text>
      {freeze.status !== 'ok' ? (
        <Text tone="secondary">{unavailableText(freeze.status)}</Text>
      ) : freeze.value === null ? (
        <Text tone="secondary">No freeze frame saved.</Text>
      ) : (
        <Card>
          <Text tone="secondary">Values saved when {freeze.value.code} was recorded. These are not live.</Text>
          {freeze.value.values.map((v) => {
            const shown = convertForDisplay(v.unit, v.value, system);
            return (
              <View key={v.sensorId} style={styles.row}>
                <Text style={styles.name}>{v.label}</Text>
                <Text numeric>
                  {formatNumber(shown.value, v.decimals)} {shown.unit}
                </Text>
              </View>
            );
          })}
        </Card>
      )}

      <Text variant="title">Readiness monitors</Text>
      {readiness.status !== 'ok' ? (
        <Text tone="secondary">{unavailableText(readiness.status)}</Text>
      ) : (
        <Card>
          {readiness.value.monitors.length === 0 ? <Text tone="secondary">The car reports no monitors.</Text> : null}
          {readiness.value.monitors.map((m) => (
            <View key={m.name} style={styles.row}>
              <Text style={styles.name}>{m.name}</Text>
              <Text tone={m.complete ? 'live' : 'warn'}>{m.complete ? 'Complete' : 'Not complete'}</Text>
            </View>
          ))}
        </Card>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  row: { flexDirection: 'row', gap: spacing.md },
  name: { flex: 1 },
});
