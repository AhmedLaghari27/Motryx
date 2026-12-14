import React from 'react';
import { Pressable, StyleSheet } from 'react-native';
import { useTheme } from '@/theme/ThemeProvider';
import { minTouchTarget, radius, spacing } from '@/theme/tokens';
import { Text } from './Text';

type Props = { label: string; selected: boolean; onPress: () => void; accessibilityLabel?: string };

/** A filter chip. The selected state shows in text weight and border, not color alone. */
export function Chip({ label, selected, onPress, accessibilityLabel }: Props) {
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      accessibilityLabel={accessibilityLabel ?? label}
      hitSlop={{ top: 6, bottom: 6 }}
      onPress={onPress}
      style={({ pressed }) => [
        styles.chip,
        {
          backgroundColor: pressed ? colors.surfacePressed : colors.surfaceRaised,
          borderColor: selected ? colors.accent : colors.border,
        },
      ]}
    >
      {selected ? (
        <Text variant="label" tone="accent" accessible={false}>
          ✓
        </Text>
      ) : null}
      <Text variant="label" tone={selected ? 'accent' : 'secondary'}>
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  chip: {
    minHeight: minTouchTarget,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    justifyContent: 'center',
    paddingHorizontal: spacing.md + 2,
    paddingVertical: spacing.sm,
    borderRadius: radius.chip,
    borderWidth: 1.5,
  },
});
