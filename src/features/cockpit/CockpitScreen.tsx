import { DriveScreen } from '@/features/drive/DriveScreen';
import React, { useCallback, useMemo, useState } from 'react';
import { Modal, StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RootStackParamList } from '@/app/routes';
import { Badge, Button, EmptyState, ErrorState, LoadingState, Screen, Text } from '@/components';
import { activeLayout, activePage } from '@/core/dashboard/model';
import { poller } from '@/core/telemetry/instances';
import { useConnectionStore } from '@/state/connection.store';
import { useDashboardStore } from '@/state/dashboard.store';
import { useDiscoveryStore } from '@/state/discovery.store';
import { useRecordingStore } from '@/state/recording.store';
import { formatDuration } from '@/utils/duration';
import { usePreferencesStore } from '@/state/preferences.store';
import { spacing } from '@/theme/tokens';
import { useNow } from '@/utils/useNow';
import { CockpitEditor } from './CockpitEditor';
import { CockpitSwitcher } from './CockpitSwitcher';
import { CockpitTileView } from './CockpitTileView';
import { buildTiles, tileWidth } from './layout';

const OWNER = 'cockpit';
const GAP = spacing.md;

export function CockpitScreen() {
  const [drive, setDrive] = useState(false);
  const exitDrive = useCallback(() => setDrive(false), []);
  const openDrive = useCallback(() => setDrive(true), []);
  return drive ? (
    <Modal
      visible
      presentationStyle="fullScreen"
      supportedOrientations={['portrait', 'landscape']}
      onRequestClose={exitDrive}
    >
      <DriveScreen onExit={exitDrive} />
    </Modal>
  ) : (
    <CockpitDashboard onDrive={openDrive} />
  );
}

function CockpitDashboard({ onDrive }: { onDrive: () => void }) {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const connected = useConnectionStore((s) => s.state === 'connected');
  const simulated = useConnectionStore((s) => s.target?.simulated === true);
  const capabilities = useDiscoveryStore((s) => s.capabilities);
  const discoveryFailed = useDiscoveryStore((s) => s.status === 'error');
  const retryDiscovery = useDiscoveryStore((s) => s.run);
  const unitSystem = usePreferencesStore((s) => s.prefs.unitSystem);
  const dashboardStatus = useDashboardStore((s) => s.status);
  const dashboard = useDashboardStore((s) => s.state);
  const page = activePage(dashboard);

  const recording = useRecordingStore((s) => s.status);
  const recordingProblem = useRecordingStore((s) => s.problem);
  const startRecording = useRecordingStore((s) => s.start);
  const stopRecording = useRecordingStore((s) => s.stop);
  const [editing, setEditing] = useState(false);
  const [width, setWidth] = useState(0);
  const now = useNow(1000);

  const tiles = useMemo(() => buildTiles(page.tiles, capabilities), [page, capabilities]);
  const polled = tiles.filter((t) => t.availability === 'supported').length;

  // Cockpit sensors get priority, and are asked for only while this tab is open.
  useFocusEffect(
    useCallback(() => {
      poller.setInterest(
        OWNER,
        tiles.map((t) => t.sensor.pid),
        'foreground',
      );
      return () => poller.clearInterest(OWNER);
    }, [tiles]),
  );

  const onLayout = (event: LayoutChangeEvent) => setWidth(event.nativeEvent.layout.width);

  if (dashboardStatus === 'error')
    return (
      <Screen>
        <ErrorState
          title="Could not load layouts"
          message="Your saved layouts could not be read."
          actionLabel="Try again"
          onAction={() => void useDashboardStore.getState().hydrate()}
        />
      </Screen>
    );

  if (dashboardStatus === 'loading') {
    return (
      <Screen>
        <LoadingState label="Loading your cockpit" />
      </Screen>
    );
  }

  if (tiles.length === 0 && !editing) {
    const others = activeLayout(dashboard).pages.length > 1 || dashboard.layouts.length > 1;
    return (
      <Screen scroll>
        <Button label="Open Drive" onPress={onDrive} />
        <CockpitSwitcher state={dashboard} />
        <EmptyState
          icon="cockpit"
          title={`No sensors on ${page.name} yet`}
          message={
            connected
              ? 'Open Live Data and tap + on the sensors you want here.'
              : 'Connect an adapter, then add sensors from Live Data.'
          }
          actionLabel={connected ? undefined : 'Connect adapter'}
          onAction={connected ? undefined : () => navigation.navigate('Connection')}
        />
        <Button
          label={others ? 'Edit layouts and pages' : 'Edit cockpit'}
          variant="secondary"
          onPress={() => setEditing(true)}
        />
      </Screen>
    );
  }

  const polling = connected && polled > 0;
  const status = polling
    ? `Polling ${polled} ${polled === 1 ? 'sensor' : 'sensors'}`
    : connected
      ? 'Not polling'
      : 'Not polling · not connected';

  return (
    <Screen scroll>
      <Button label="Open Drive" onPress={onDrive} />
      {simulated ? <Badge label="Simulated adapter · not real car data" tone="warn" /> : null}
      <View style={styles.bar}>
        <Text variant="label" tone={polling ? 'live' : 'secondary'} style={styles.status}>
          {status}
        </Text>
        <Button
          label={editing ? 'Done' : 'Edit'}
          variant="secondary"
          onPress={() => setEditing((v) => !v)}
        />
      </View>

      <View style={styles.bar}>
        <Text variant="label" tone={recording.active ? 'error' : 'secondary'} style={styles.status}>
          {recording.active && recording.startedAt !== null
            ? `Recording · ${formatDuration(now - recording.startedAt)}`
            : 'Not recording'}
        </Text>
        <Button
          label={recording.active ? 'Stop' : 'Record'}
          variant="secondary"
          onPress={() => void (recording.active ? stopRecording() : startRecording())}
        />
      </View>
      {recordingProblem && !recording.active ? <Text tone="warn">{recordingProblem}</Text> : null}
      {recording.error ? <Text tone="error">{recording.error}</Text> : null}

      {connected && discoveryFailed ? (
        <Button
          label="Check supported sensors again"
          variant="secondary"
          onPress={() => void retryDiscovery()}
        />
      ) : null}

      {editing ? null : <CockpitSwitcher state={dashboard} />}

      {editing ? (
        <CockpitEditor tiles={tiles} state={dashboard} system={unitSystem} />
      ) : (
        <View testID="cockpit-grid" style={styles.grid} onLayout={onLayout}>
          {width > 0
            ? tiles.map((tile) => (
                <CockpitTileView
                  key={tile.sensor.id}
                  tile={tile}
                  connected={connected}
                  now={now}
                  system={unitSystem}
                  width={tileWidth(width, tile.wide, GAP)}
                />
              ))
            : null}
        </View>
      )}

      {!connected ? (
        <Button label="Connect adapter" onPress={() => navigation.navigate('Connection')} />
      ) : null}
      <Button
        label="Recorded sessions"
        variant="secondary"
        onPress={() => navigation.navigate('Sessions')}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  status: { flex: 1 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: GAP },
});
