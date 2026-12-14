import { useMounted } from '@/utils/useMounted';
import React, { useCallback, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useFocusEffect, useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RootStackParamList } from '@/app/routes';
import { Badge, Button, Card, ErrorState, LoadingState, Screen, Text } from '@/components';
import { getSensorById } from '@/core/obd/pid-registry/registry';
import { getDatabase } from '@/data/database/database';
import { deleteSession, getSession, getSessionStats } from '@/data/repositories/sessionRepository';
import { usePreferencesStore } from '@/state/preferences.store';
import { spacing } from '@/theme/tokens';
import type { Session, SensorStats } from '@/types/session';
import { convertForDisplay, formatNumber } from '@/utils/units';
import { endText, sessionDuration, sessionTitle } from './sessionText';

type Loaded = { session: Session; stats: SensorStats[] };

export function SessionDetailScreen() {
  const isMounted = useMounted();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { sessionId } = useRoute<RouteProp<RootStackParamList, 'SessionDetail'>>().params;
  const system = usePreferencesStore((s) => s.prefs.unitSystem);
  const [data, setData] = useState<Loaded | null | 'failed'>(null);
  const [confirming, setConfirming] = useState(false);

  const load = useCallback(async () => {
    try {
      const db = await getDatabase();
      const session = await getSession(db, sessionId);
      const loaded = session ? { session, stats: await getSessionStats(db, sessionId) } : 'failed' as const;
      if (isMounted()) setData(loaded);
    } catch {
      if (isMounted()) setData('failed');
    }
  }, [sessionId, isMounted]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const remove = async () => {
    try {
      await deleteSession(await getDatabase(), sessionId);
      if (isMounted()) navigation.goBack();
    } catch {
      if (isMounted()) setConfirming(false);
    }
  };

  if (data === 'failed') {
    return (
      <Screen>
        <ErrorState title="Session not found" message="It may have been deleted." actionLabel="Back" onAction={() => navigation.goBack()} />
      </Screen>
    );
  }
  if (data === null) {
    return (
      <Screen>
        <LoadingState label="Opening session" />
      </Screen>
    );
  }

  const { session, stats } = data;
  return (
    <Screen scroll>
      {session.simulated ? <Badge label="Simulated · not real car data" tone="warn" /> : null}
      <Card>
        <Text variant="title">{sessionTitle(session)}</Text>
        <Text tone="secondary">
          {session.vehicleName ?? 'No vehicle'} · {session.adapterName ?? 'Unknown adapter'}
        </Text>
        <Text>Length: {sessionDuration(session)}</Text>
        <Text tone="secondary">{endText(session.endReason)}</Text>
        <Text tone="secondary">{session.sampleCount.toLocaleString()} samples saved</Text>
      </Card>

      <Text variant="title">Sensors</Text>
      <Text variant="caption" tone="secondary">
        Only live readings were saved. Gaps are times the car did not answer or the link was down.
      </Text>
      {stats.length === 0 ? <Text tone="secondary">No readings were saved.</Text> : null}
      {stats.map((s) => {
        const sensor = getSensorById(s.sensorId);
        const unit = sensor?.unit ?? '';
        const show = (v: number) => {
          const c = convertForDisplay(unit, v, system);
          return `${formatNumber(c.value, sensor?.decimals ?? 0)}`;
        };
        const shownUnit = convertForDisplay(unit, 0, system).unit;
        return (
          <Card key={s.sensorId}>
            <Text variant="title">{sensor?.label ?? s.sensorId}</Text>
            <View style={styles.row}>
              <Stat label="Lowest" value={show(s.min)} />
              <Stat label="Average" value={show(s.avg)} />
              <Stat label="Highest" value={show(s.max)} />
            </View>
            <Text variant="caption" tone="secondary">
              {shownUnit} · {s.count.toLocaleString()} readings
            </Text>
          </Card>
        );
      })}

      {confirming ? (
        <Card>
          <Text>Delete this session and its readings? This cannot be undone.</Text>
          <Button label="Delete session" onPress={() => void remove()} />
          <Button label="Keep it" variant="secondary" onPress={() => setConfirming(false)} />
        </Card>
      ) : (
        <Button label="Delete session…" variant="secondary" onPress={() => setConfirming(true)} />
      )}
    </Screen>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.stat}>
      <Text variant="caption" tone="secondary">
        {label}
      </Text>
      <Text variant="title" numeric>
        {value}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: spacing.md },
  stat: { flex: 1 },
});
