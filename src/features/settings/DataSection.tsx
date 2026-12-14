import { useMounted } from '@/utils/useMounted';
import React, { useState } from 'react';
import { Pressable, StyleSheet } from 'react-native';
import { Button, Card, Text } from '@/components';
import { eraseEverything, eraseSessions } from '@/state/erase';
import { useTheme } from '@/theme/ThemeProvider';
import { minTouchTarget, radius } from '@/theme/tokens';

type Kind = 'sessions' | 'everything';

const COPY: Record<Kind, { open: string; warning: string; hold: string; done: string }> = {
  sessions: {
    open: 'Delete recorded sessions…',
    warning:
      'This deletes every recorded session and its readings. Your vehicles and settings stay.',
    hold: 'Hold for 2 seconds to delete sessions',
    done: 'Recorded sessions deleted.',
  },
  everything: {
    open: 'Erase all Motryx data…',
    warning:
      'This deletes your vehicles, recorded sessions, performance runs and settings, and shows the welcome screens again. It cannot be undone.',
    hold: 'Hold for 2 seconds to erase everything',
    done: 'All data erased.',
  },
};

/** Deleting is permanent, so each action takes two steps: open it, then press and hold. */
export function DataSection() {
  const isMounted = useMounted();
  const { colors } = useTheme();
  const [open, setOpen] = useState<Kind | null>(null);
  const [message, setMessage] = useState<{ text: string; ok: boolean } | null>(null);

  const run = async (kind: Kind) => {
    setOpen(null);
    const ok = await (kind === 'sessions' ? eraseSessions() : eraseEverything());
    if (!isMounted()) return;
    setMessage({ ok, text: ok ? COPY[kind].done : 'Could not delete the data. Try again.' });
  };

  return (
    <>
      <Text variant="title">Your data</Text>
      {message ? <Text tone={message.ok ? 'live' : 'error'}>{message.text}</Text> : null}
      {(['sessions', 'everything'] as const).map((kind) =>
        open === kind ? (
          <Card key={kind}>
            <Text>{COPY[kind].warning}</Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={COPY[kind].hold}
              delayLongPress={2000}
              onLongPress={() => void run(kind)}
              style={({ pressed }) => [
                styles.hold,
                { backgroundColor: colors.error, opacity: pressed ? 0.7 : 1 },
              ]}
            >
              <Text variant="button" style={{ color: colors.onAccent }}>
                {COPY[kind].hold}
              </Text>
            </Pressable>
            <Button label="Keep my data" variant="secondary" onPress={() => setOpen(null)} />
          </Card>
        ) : (
          <Button
            key={kind}
            label={COPY[kind].open}
            variant="secondary"
            onPress={() => {
              setMessage(null);
              setOpen(kind);
            }}
          />
        ),
      )}
    </>
  );
}

const styles = StyleSheet.create({
  hold: {
    minHeight: minTouchTarget,
    borderRadius: radius.control,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
