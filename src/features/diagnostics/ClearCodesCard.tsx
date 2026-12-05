import React, { useState } from 'react';
import { Pressable, StyleSheet } from 'react-native';
import { Button, Card, Text } from '@/components';
import { useDiagnosticsStore } from '@/state/diagnostics.store';
import { useTheme } from '@/theme/ThemeProvider';
import { minTouchTarget, radius } from '@/theme/tokens';

const HOLD_MS = 2000;

/** Clearing destroys evidence, so it takes two deliberate steps: open, then press and hold. */
export function ClearCodesCard() {
  const { colors } = useTheme();
  const clear = useDiagnosticsStore((s) => s.clear);
  const [open, setOpen] = useState(false);

  if (!open) return <Button label="Clear codes…" variant="secondary" onPress={() => setOpen(true)} />;

  return (
    <Card>
      <Text variant="title">Before you clear</Text>
      <Text>
        This erases stored and pending codes, the freeze frame and readiness results. A mechanic may need
        them, and an emissions inspection can fail until the monitors run again.
      </Text>
      <Text tone="secondary">It does not repair the fault. Park, then turn the ignition on with the engine off.</Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Hold to clear codes"
        delayLongPress={HOLD_MS}
        onLongPress={() => {
          setOpen(false);
          void clear();
        }}
        style={({ pressed }) => [styles.hold, { backgroundColor: colors.error, opacity: pressed ? 0.7 : 1 }]}
      >
        <Text variant="button" style={{ color: colors.onAccent }}>
          Hold for 2 seconds to clear
        </Text>
      </Pressable>
      <Button label="Keep codes" variant="secondary" onPress={() => setOpen(false)} />
    </Card>
  );
}

const styles = StyleSheet.create({
  hold: { minHeight: minTouchTarget, borderRadius: radius.control, alignItems: 'center', justifyContent: 'center' },
});
