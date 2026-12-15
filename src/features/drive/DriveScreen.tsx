import React, { useCallback, useMemo, useState } from 'react';
import {
  AppState,
  BackHandler,
  ScrollView,
  StyleSheet,
  View,
  useWindowDimensions,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { Badge, Button, Chip, ConnectionBadge, Screen, Text, TextField } from '@/components';
import { Dial } from '@/components/Dial';
import {
  defaultRange,
  displayUnit,
  fraction,
  outsideRange,
  toDisplayValue,
} from '@/core/dashboard/gaugeRange';
import type { TileRange } from '@/core/dashboard/model';
import { getSensorById } from '@/core/obd/pid-registry/registry';
import { speedView } from '@/core/gps/gpsReading';
import { poller } from '@/core/telemetry/instances';
import { useReading } from '@/core/telemetry/useReading';
import { useConnectionStore } from '@/state/connection.store';
import { useDiscoveryStore } from '@/state/discovery.store';
import { useGpsStore } from '@/state/gps.store';
import { usePreferencesStore } from '@/state/preferences.store';
import { PermissionGate } from '@/features/permissions/PermissionGate';
import { useTheme } from '@/theme/ThemeProvider';
import { radius, spacing } from '@/theme/tokens';
import type { Reading } from '@/types/telemetry';
import { describeReading, readingMetadata, toDisplayReading } from '@/utils/readingDisplay';
import { spokenReading } from '@/utils/spokenReading';
import { useNow } from '@/utils/useNow';
import { drivePids, driveReading, driveSensors, parseRpmScale, type SpeedSource } from './model';

const OWNER = 'drive';
let lease = 0;
const RPM = getSensorById('engine.rpm')!;
const SPEED = getSensorById('vehicle.speed')!;
const SPEED_RANGE = defaultRange(SPEED);

/** A dedicated view entered from Cockpit. Unmounting Cockpit releases its own polling interests. */
export function DriveScreen({ onExit }: { onExit?: () => void }) {
  const { colors } = useTheme();
  const { width, height } = useWindowDimensions();
  const landscape = width > height;
  const [glance, setGlance] = useState(false);
  const [source, setSource] = useState<SpeedSource>('obd');
  const [settings, setSettings] = useState(false);
  const [rpmMax, setRpmMax] = useState(String(defaultRange(RPM).max));
  const [redStart, setRedStart] = useState('6500');
  const [scale, setScale] = useState({ max: defaultRange(RPM).max, red: 6500 });
  const [error, setError] = useState<string | null>(null);
  const caps = useDiscoveryStore((s) => s.capabilities);
  const connected = useConnectionStore((s) => s.state === 'connected');
  const gpsFailed = useGpsStore((s) => s.status === 'error');
  const simulated = useConnectionStore((s) => s.target?.simulated === true);
  const ids = useMemo(() => driveSensors(caps, source), [caps, source]);
  const pids = useMemo(() => (connected ? drivePids(caps, source) : []), [caps, connected, source]);
  const rpmRange = useMemo(() => ({ min: 0, max: scale.max }), [scale.max]);
  // Preserve usable dial sizes; portrait stacks, landscape puts both on one row.
  // Leave a text column beside each dial and room for the navigation bar.
  const column = landscape ? (width - 100) / 2 : width - 16;
  const size = Math.max(
    150,
    Math.min(320, column - 140, landscape ? height - 244 : (height - 350) / 2),
  );

  useFocusEffect(
    useCallback(() => {
      const back = BackHandler.addEventListener('hardwareBackPress', () => {
        if (!onExit) return false;
        onExit();
        return true;
      });
      return () => back.remove();
    }, [onExit]),
  );
  useFocusEffect(
    useCallback(() => {
      let releaseAwake: (() => void) | null = null;
      const release = () => {
        poller.clearInterest(OWNER);
        releaseAwake?.();
        releaseAwake = null;
      };
      const resume = () => {
        release();
        poller.setInterest(OWNER, pids, 'foreground');
        const tag = `motryx-drive-${++lease}`;
        let released = false;
        const disable = () => {
          void deactivateKeepAwake(tag).catch(() => undefined);
        };
        releaseAwake = () => {
          released = true;
          disable();
        };
        void activateKeepAwakeAsync(tag)
          .then(() => {
            if (released) disable();
          })
          .catch(() => undefined);
      };
      if (AppState.currentState === 'active' || AppState.currentState === null) resume();
      const app = AppState.addEventListener('change', (state) => {
        if (state === 'active') resume();
        else release();
      });
      return () => {
        app.remove();
        release();
      };
    }, [pids]),
  );

  return (
    <Screen
      edges={onExit ? ['top', 'bottom', 'left', 'right'] : ['top', 'left', 'right']}
      contentStyle={styles.screen}
    >
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.toolbar}>
          {onExit ? <Button label="Cockpit" variant="ghost" onPress={onExit} /> : null}
          <Text variant="title" style={styles.grow}>
            Drive
          </Text>
          <Button
            label={glance ? 'Show dials' : 'Glance mode'}
            variant="secondary"
            onPress={() => setGlance(!glance)}
          />
          <View style={styles.toolbar}>
            <Text variant="label" tone="secondary">
              Speed source
            </Text>
            <Chip label="OBD" selected={source === 'obd'} onPress={() => setSource('obd')} />
            <Chip label="GPS" selected={source === 'gps'} onPress={() => setSource('gps')} />
            <Button
              label={settings ? 'Close setup' : 'Dial setup'}
              variant="ghost"
              onPress={() => setSettings(!settings)}
            />
          </View>
        </View>
        {simulated ? <Badge label="Simulated adapter · not real car data" tone="warn" /> : null}
        {settings ? (
          <View style={[styles.setup, { backgroundColor: colors.surfaceRaised }]}>
            <Text>
              Display scale only. The red band is a reference, not your vehicle’s verified redline.
            </Text>
            <TextField
              label="RPM maximum"
              keyboardType="decimal-pad"
              value={rpmMax}
              onChangeText={setRpmMax}
            />
            <TextField
              label="Red band starts at RPM"
              keyboardType="decimal-pad"
              value={redStart}
              onChangeText={setRedStart}
            />
            {error ? <Text tone="error">{error}</Text> : null}
            <Button
              label="Apply scale"
              onPress={() => {
                const parsed = parseRpmScale(rpmMax, redStart);
                if (!parsed) {
                  setError(
                    'Enter a maximum from 1,000 to 20,000 RPM and a red-band start above zero and below it.',
                  );
                  return;
                }
                setScale(parsed);
                setError(null);
                setSettings(false);
              }}
            />
          </View>
        ) : null}
        <View
          testID={landscape ? 'drive-landscape' : 'drive-portrait'}
          style={[styles.instruments, landscape && styles.sideBySide]}
        >
          <ObdInstrument
            id="engine.rpm"
            label="Engine RPM"
            size={size}
            range={rpmRange}
            redFrom={scale.red / scale.max}
            glance={glance}
          />
          {source === 'obd' ? (
            <ObdInstrument
              id="vehicle.speed"
              label="Speed"
              size={size}
              range={SPEED_RANGE}
              glance={glance}
            />
          ) : (
            <GpsInstrument size={size} glance={glance} />
          )}
        </View>
        <View style={styles.support}>
          {ids
            .filter((id) => id !== 'engine.rpm' && id !== 'vehicle.speed')
            .map((id) => (
              <ObdInstrument key={id} id={id} label={getSensorById(id)!.label} compact />
            ))}
          <View style={styles.connection}>
            <ConnectionBadge />
          </View>
        </View>
        {source === 'gps' ? (
          <>
            <PermissionGate kind="location">
              <GpsTracking />
            </PermissionGate>
            {gpsFailed ? (
              <Button
                label="Retry GPS"
                variant="secondary"
                onPress={() => {
                  void useGpsStore.getState().start(OWNER);
                }}
              />
            ) : null}
          </>
        ) : null}
        {!glance ? (
          <Text variant="caption" tone="secondary">
            RPM reference band: {(scale.red / 1000).toFixed(1)}–{(scale.max / 1000).toFixed(1)} ×
            1,000. Set up before driving.
          </Text>
        ) : null}
      </ScrollView>
    </Screen>
  );
}

function GpsTracking() {
  useFocusEffect(
    useCallback(() => {
      const resume = () => {
        void useGpsStore.getState().start(OWNER);
      };
      const stop = () => useGpsStore.getState().stop(OWNER);
      if (AppState.currentState === 'active' || AppState.currentState === null) resume();
      const app = AppState.addEventListener('change', (state) => {
        if (state === 'active') resume();
        else stop();
      });
      return () => {
        app.remove();
        stop();
      };
    }, []),
  );
  return null;
}

type InstrumentProps = {
  label: string;
  size?: number;
  range?: TileRange;
  redFrom?: number;
  glance?: boolean;
  compact?: boolean;
};
function ObdInstrument({ id, ...props }: InstrumentProps & { id: string }) {
  const latest = useReading(id);
  const caps = useDiscoveryStore((s) => s.capabilities);
  const connected = useConnectionStore((s) => s.state === 'connected');
  const now = useNow(1000);
  const view = driveReading(id, latest, caps, connected, now, poller.staleAfterFor(id));
  return <Instrument {...props} {...view} now={now} />;
}
function GpsInstrument(props: Pick<InstrumentProps, 'size' | 'glance'>) {
  const snapshot = useGpsStore((s) => s.snapshot);
  const status = useGpsStore((s) => s.status);
  const problem = useGpsStore((s) => s.problem);
  const now = useNow(1000);
  const view = speedView(snapshot);
  const reading: Reading =
    status === 'error'
      ? {
          ...view.reading,
          value: null,
          status: 'error',
          error: {
            code: 'NO_DATA',
            message: problem === 'PERMISSION' ? 'Location access denied' : 'GPS unavailable',
          },
        }
      : view.reading;
  return (
    <Instrument
      {...props}
      label="Speed"
      range={SPEED_RANGE}
      reading={reading}
      waiting={
        status === 'error'
          ? undefined
          : status !== 'running'
            ? 'Waiting for GPS access'
            : view.waiting
      }
      now={now}
    />
  );
}

export function Instrument({
  label,
  reading,
  now,
  waiting,
  size = 280,
  range,
  redFrom,
  glance = false,
  compact = false,
}: InstrumentProps & { reading: Reading; now: number; waiting?: string }) {
  const { colors } = useTheme();
  const { fontScale, width, height } = useWindowDimensions();
  const inline = !compact && !glance && (width > height ? width >= 680 : width >= 340);
  const largeText = fontScale > 1.3;
  const units = usePreferencesStore((s) => s.prefs.unitSystem);
  const shown = { ...toDisplayReading(reading, units), unit: displayUnit(reading.unit, units) };
  const view = describeReading(shown, now);
  const value = typeof reading.value === 'number' ? reading.value : null;
  const fill = range ? fraction(value, range) : null;
  const labels = useMemo(
    () =>
      range
        ? Array.from({ length: 9 }, (_, i) => {
            const n = range.min + ((range.max - range.min) * i) / 8;
            return reading.unit === 'rpm'
              ? String(Number((n / 1000).toFixed(1)))
              : String(Math.round(toDisplayValue(reading.unit, n, units)));
          })
        : undefined,
    [range, reading.unit, units],
  );
  const valueText = waiting ? '—' : view.valueText;
  const state = waiting
    ? `Unknown · ${waiting}`
    : view.detail && !view.detail.startsWith(view.statusLabel)
      ? `${view.statusLabel} · ${view.detail}`
      : (view.detail ?? view.statusLabel);
  const tone =
    reading.status === 'live' && !waiting
      ? 'primary'
      : reading.status === 'error'
        ? 'error'
        : 'stale';
  const numbers = (
    <View style={styles.digital}>
      <Text
        numeric
        tone={tone}
        numberOfLines={1}
        adjustsFontSizeToFit
        style={{
          fontSize: compact ? 26 : glance ? 76 : Math.min(42, size * 0.135),
          lineHeight: compact ? 32 : glance ? 86 : Math.min(48, size * 0.16),
        }}
      >
        {valueText}
      </Text>
      <Text variant="unit" tone="secondary">
        {shown.unit}
      </Text>
      {!compact && !glance && (waiting || !['live', 'stale'].includes(reading.status)) ? (
        <Text variant="caption" tone="secondary">
          {waiting ? 'Waiting' : view.statusLabel}
        </Text>
      ) : null}
    </View>
  );
  return (
    <View
      accessible
      accessibilityLabel={spokenReading(label, shown, now, waiting)}
      style={[
        styles.instrument,
        { backgroundColor: colors.surface, borderColor: colors.border },
        compact
          ? styles.compact
          : [styles.main, width > height && { flexBasis: 0 }, inline && styles.inline],
      ]}
    >
      {compact || glance ? (
        numbers
      ) : (
        <Dial
          key={`${shown.unit}:${range?.max}`}
          reading={shown}
          fill={fill}
          waiting={waiting}
          size={size}
          tickLabels={labels}
          redFrom={redFrom}
        >
          {largeText ? null : numbers}
        </Dial>
      )}
      <View style={inline ? styles.sideInfo : styles.info}>
        <Text variant="label" tone="secondary">
          {label}
        </Text>
        {largeText && !compact && !glance ? numbers : null}
        <Text variant={compact ? 'caption' : 'label'} tone={tone}>
          {state}
        </Text>
        <Text variant="caption" tone="secondary">
          {readingMetadata(shown, now)}
        </Text>
        {!compact && reading.unit === 'rpm' && !glance ? (
          <Text variant="caption" tone="secondary">
            Scale × 1,000 rpm
          </Text>
        ) : null}
        {range &&
        !waiting &&
        (reading.status === 'live' || reading.status === 'stale') &&
        outsideRange(value, range) ? (
          <Text variant="caption" tone="warn">
            Outside the gauge range
          </Text>
        ) : null}
      </View>
    </View>
  );
}
const styles = StyleSheet.create({
  screen: { padding: spacing.sm, gap: spacing.sm },
  content: { gap: spacing.md, paddingBottom: spacing.lg },
  grow: { flexGrow: 1, minWidth: 72 },
  toolbar: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: spacing.sm },
  instruments: { alignItems: 'center', gap: spacing.md },
  sideBySide: { flexDirection: 'row', justifyContent: 'center', alignItems: 'stretch' },
  main: { alignSelf: 'stretch', flexShrink: 1, flexGrow: 1, flexBasis: 'auto' },
  inline: { flexDirection: 'row', gap: spacing.sm },
  sideInfo: { flex: 1, gap: spacing.sm },
  info: { alignItems: 'center', gap: spacing.xs },
  instrument: {
    borderWidth: 1,
    borderRadius: radius.hero,
    padding: spacing.sm,
    alignItems: 'center',
    gap: spacing.xs,
  },
  digital: { alignItems: 'center', maxWidth: '72%' },
  support: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, alignItems: 'stretch' },
  compact: { flex: 1, minWidth: 140, borderRadius: radius.control },
  connection: { justifyContent: 'center', alignItems: 'center', padding: spacing.sm },
  setup: { padding: spacing.lg, gap: spacing.md, borderRadius: radius.control },
});
