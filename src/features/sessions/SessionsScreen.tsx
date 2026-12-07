import React, { useCallback, useState } from 'react';
import { FlatList, Pressable, StyleSheet, View } from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RootStackParamList } from '@/app/routes';
import { Badge, Card, EmptyState, ErrorState, LoadingState, Screen, Text } from '@/components';
import { getDatabase } from '@/data/database/database';
import { closeInterruptedSessions, listSessions } from '@/data/repositories/sessionRepository';
import { activeSessionId } from '@/state/recording.store';
import { spacing } from '@/theme/tokens';
import type { Session } from '@/types/session';
import { sessionDuration, sessionTitle } from './sessionText';

export function SessionsScreen() {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const [sessions, setSessions] = useState<Session[] | null>(null);
  const [failed, setFailed] = useState(false);

  const load = useCallback(async () => {
    try {
      const db = await getDatabase();
      await closeInterruptedSessions(db, activeSessionId());
      setSessions(await listSessions(db));
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  if (failed) {
    return (
      <Screen>
        <ErrorState title="Could not open sessions" message="Your recordings could not be read." actionLabel="Try again" onAction={() => void load()} />
      </Screen>
    );
  }
  if (sessions === null) {
    return (
      <Screen>
        <LoadingState label="Opening sessions" />
      </Screen>
    );
  }
  if (sessions.length === 0) {
    return (
      <Screen>
        <EmptyState
          icon="inbox"
          title="No recorded sessions"
          message="Connect, add sensors to your cockpit, then tap Record on the Cockpit tab."
        />
      </Screen>
    );
  }

  return (
    <Screen>
      <FlatList
        data={sessions}
        keyExtractor={(s) => s.id}
        contentContainerStyle={styles.list}
        renderItem={({ item }) => (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Open session from ${sessionTitle(item)}`}
            onPress={() => navigation.navigate('SessionDetail', { sessionId: item.id })}
          >
            <Card>
              <Text variant="title">{sessionTitle(item)}</Text>
              <Text tone="secondary">
                {item.vehicleName ?? 'No vehicle'} · {sessionDuration(item)} · {item.sampleCount.toLocaleString()} samples
              </Text>
              <View style={styles.badges}>
                {item.simulated ? <Badge label="Simulated · not real car data" tone="warn" /> : null}
                {item.endedAt === null ? <Badge label="Recording" tone="warn" /> : null}
              </View>
            </Card>
          </Pressable>
        )}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  list: { gap: spacing.md, paddingBottom: spacing.lg },
  badges: { flexDirection: 'row', gap: spacing.sm, flexWrap: 'wrap' },
});
