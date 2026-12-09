import { RunHistory } from './RunHistory';
import { RunResults, HistoryStatus } from './RunResults';
import { useRunHistoryStore } from '@/state/runHistory.store';
import { RunScreen } from './RunScreen';
import React, { useCallback, useState, useEffect } from 'react';
import { AppState, Pressable, StyleSheet, Switch, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { Button, Card, Screen, Text } from '@/components';
import { QUALITY_LABEL } from '@/core/gps/quality';
import { QUALITY_TONE } from '@/core/gps/gpsReading';
import { BLOCKER_ORDER } from '@/core/performance/arming';
import {
  BRAKING_TEXT,
  blockerText,
  CANCEL_TEXT,
  INVALID_TEXT,
  SAFETY_CONFIRM,
  SAFETY_TEXT,
  startInstruction,
} from '@/core/performance/copy';
import { countdownSeconds, readyBlockers, type RunState } from '@/core/performance/machine';
import { BUILT_IN_TESTS, TEST_GROUPS, type TestDef } from '@/core/performance/tests';
import { PermissionGate } from '@/features/permissions/PermissionGate';
import { useGpsStore } from '@/state/gps.store';
import { usePerformanceStore } from '@/state/performance.store';
import { useTheme } from '@/theme/ThemeProvider';
import { minTouchTarget, radius, spacing } from '@/theme/tokens';
import { tapHaptic, warningHaptic } from '@/utils/haptics';
import { useNow } from '@/utils/useNow';

const OWNER = 'performance-screen';
const HOLD_MS = 2000;

export function PerformanceScreen() {
  const phase = usePerformanceStore((s) => s.run.phase);
  const [history, setHistory] = useState(false);
  const active = phase === 'measuring' || phase === 'countdown' || phase === 'ready';
  return (
    <Screen scroll={!history && phase !== 'measuring'}>
      {history ? (
        <RunHistory onBack={() => setHistory(false)} />
      ) : (
        <>
          {!active ? (
            <Button label="Run history" variant="secondary" onPress={() => setHistory(true)} />
          ) : null}
          <PermissionGate kind="location">
            <PerformanceBody />
          </PermissionGate>
        </>
      )}
    </Screen>
  );
}

/** Choose a test, confirm it is a closed course, hold to arm, count down. Nothing here starts by accident. */
export function PerformanceBody() {
  const run = usePerformanceStore((s) => s.run);
  const { start, stop } = useGpsStore.getState();
  const history = useRunHistoryStore((s) => s.runs);
  const latestId = useRunHistoryStore((s) => s.latestId);
  useEffect(() => {
    void useRunHistoryStore.getState().load();
  }, []);
  const result = history.find(
    (r) => r.id === latestId && 'test' in run && r.testId === run.test.id && r.status === run.phase,
  );

  useFocusEffect(
    useCallback(() => {
      void start(OWNER);
      void activateKeepAwakeAsync('motryx-performance').catch(() => undefined);
      const listener = AppState.addEventListener('change', (state) => {
        if (state !== 'active') usePerformanceStore.getState().interrupt();
      });
      return () => {
        listener.remove();
        // Leaving the screen ends any run that has not finished. Nothing keeps timing in the background.
        usePerformanceStore.getState().cancel();
        usePerformanceStore.getState().reset();
        stop(OWNER);
        void deactivateKeepAwake('motryx-performance').catch(() => undefined);
      };
    }, [start, stop]),
  );

  if (
    result &&
    (run.phase === 'completed' || run.phase === 'invalid' || run.phase === 'cancelled')
  ) {
    return (
      <>
        <HistoryStatus />
        <RunResults key={result.id} result={result} />
        <Button
          label={`Try ${run.test.label} again`}
          onPress={() => usePerformanceStore.getState().select(run.test)}
        />
        <Button
          label="Back to tests"
          variant="secondary"
          onPress={() => usePerformanceStore.getState().reset()}
        />
      </>
    );
  }

  switch (run.phase) {
    case 'idle':
      return <Picker />;
    case 'ready':
      return <Ready run={run} />;
    case 'countdown':
      return <Countdown run={run} />;
    case 'measuring':
    case 'completed':
      return <RunScreen run={run} />;
    case 'cancelled':
      return <Ended title="Run cancelled" message={CANCEL_TEXT[run.reason]} test={run.test} />;
    case 'invalid':
      return <Ended title="Run invalid" message={INVALID_TEXT[run.reason]} test={run.test} />;
  }
}

function SafetyCard() {
  return (
    <Card>
      <Text variant="title">Closed course only</Text>
      <Text>{SAFETY_TEXT}</Text>
    </Card>
  );
}

function Picker() {
  const select = usePerformanceStore((s) => s.select);
  return (
    <>
      <SafetyCard />
      {TEST_GROUPS.map((group) => (
        <View key={group} style={styles.group}>
          <Text variant="label" tone="secondary">
            {group}
          </Text>
          {BUILT_IN_TESTS.filter((e) => e.group === group).map(({ test }) => (
            <Button
              key={test.id}
              label={test.label}
              variant="secondary"
              accessibilityLabel={`Choose ${test.label}`}
              onPress={() => select(test)}
            />
          ))}
        </View>
      ))}
    </>
  );
}

function Ready({ run }: { run: Extract<RunState, { phase: 'ready' }> }) {
  const { colors } = useTheme();
  const setSafetyAck = usePerformanceStore((s) => s.setSafetyAck);
  const arm = usePerformanceStore((s) => s.arm);
  const cancel = usePerformanceStore((s) => s.cancel);
  const snapshot = useGpsStore((s) => s.snapshot);
  const blockers = readyBlockers(run).sort(
    (a, b) => BLOCKER_ORDER.indexOf(a) - BLOCKER_ORDER.indexOf(b),
  );
  const canArm = blockers.length === 0;

  return (
    <>
      <Text variant="headline">{run.test.label}</Text>
      <SafetyCard />
      {run.test.kind === 'brake' ? (
        <Card>
          <Text variant="title">Extra care</Text>
          <Text>{BRAKING_TEXT}</Text>
        </Card>
      ) : null}

      <Card>
        <View style={styles.switchRow}>
          <Text style={styles.flex}>{SAFETY_CONFIRM}</Text>
          <Switch
            value={run.safetyAck}
            onValueChange={setSafetyAck}
            accessibilityLabel="Confirm closed course"
            trackColor={{ true: colors.accent, false: colors.border }}
          />
        </View>
      </Card>

      <Card>
        <Text variant="label" tone="secondary">
          GPS quality
        </Text>
        <Text variant="title" tone={QUALITY_TONE[snapshot.quality]}>
          {QUALITY_LABEL[snapshot.quality]}
        </Text>
        {blockers
          .filter((b) => b !== 'safety')
          .map((b) => (
            <Text key={b} tone="secondary">
              • {blockerText(b, run.test, run.stoppedFixes)}
            </Text>
          ))}
        {canArm ? <Text tone="live">Ready. {startInstruction(run.test)}</Text> : null}
      </Card>

      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Hold to arm"
        accessibilityState={{ disabled: !canArm }}
        disabled={!canArm}
        delayLongPress={HOLD_MS}
        onLongPress={() => {
          warningHaptic();
          arm();
        }}
        style={({ pressed }) => [
          styles.hold,
          { backgroundColor: canArm ? colors.accent : colors.border, opacity: pressed ? 0.7 : 1 },
        ]}
      >
        <Text variant="button" style={{ color: canArm ? colors.onAccent : colors.textDisabled }}>
          {canArm ? 'Hold for 2 seconds to arm' : 'Hold to arm (not ready)'}
        </Text>
      </Pressable>
      <Button label="Back to tests" variant="secondary" onPress={cancel} />
    </>
  );
}

function Countdown({ run }: { run: Extract<RunState, { phase: 'countdown' }> }) {
  const cancel = usePerformanceStore((s) => s.cancel);
  const now = useNow(100);
  const seconds = countdownSeconds(run, now) ?? 1;
  return (
    <>
      <Text variant="headline">{run.test.label}</Text>
      <View
        accessible
        accessibilityLiveRegion="polite"
        accessibilityLabel={`Starting in ${seconds}`}
        style={styles.center}
      >
        <Text variant="hero" numeric>
          {seconds}
        </Text>
        <Text tone="secondary">{startInstruction(run.test)}</Text>
      </View>
      <CancelButton onPress={cancel} />
    </>
  );
}

function Ended({ title, message, test }: { title: string; message: string; test: TestDef }) {
  const reset = usePerformanceStore((s) => s.reset);
  const select = usePerformanceStore((s) => s.select);
  return (
    <>
      <Text variant="headline">{title}</Text>
      <Text>{message}</Text>
      <Button label={`Try ${test.label} again`} onPress={() => select(test)} />
      <Button label="Back to tests" variant="secondary" onPress={reset} />
    </>
  );
}

/** Cancel is always one tap, and large. */
function CancelButton({ onPress, label = 'Cancel' }: { onPress: () => void; label?: string }) {
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={() => {
        tapHaptic();
        onPress();
      }}
      style={({ pressed }) => [
        styles.cancel,
        { backgroundColor: colors.error, opacity: pressed ? 0.7 : 1 },
      ]}
    >
      <Text variant="button" style={{ color: colors.onAccent }}>
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  group: { gap: spacing.sm },
  flex: { flex: 1 },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  center: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.md,
    paddingVertical: spacing.xl,
  },
  hold: {
    minHeight: minTouchTarget,
    borderRadius: radius.control,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancel: {
    minHeight: 64,
    borderRadius: radius.control,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
