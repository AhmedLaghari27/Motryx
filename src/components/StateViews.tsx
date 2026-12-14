import React from 'react';
import { StyleSheet, View } from 'react-native';
import { useTheme } from '@/theme/ThemeProvider';
import { spacing } from '@/theme/tokens';
import { Button } from './Button';
import { Icon, type IconName } from './Icon';
import { Skeleton } from './Skeleton';
import { Text } from './Text';

type StateProps = {
  title: string;
  message?: string;
  actionLabel?: string;
  onAction?: () => void;
  secondaryActionLabel?: string;
  onSecondaryAction?: () => void;
  icon?: IconName;
};

function StateView({
  tone,
  icon,
  title,
  message,
  actionLabel,
  onAction,
  secondaryActionLabel,
  onSecondaryAction,
}: StateProps & { tone: 'neutral' | 'error' }) {
  const { colors } = useTheme();
  return (
    <View style={styles.center} accessibilityRole={tone === 'error' ? 'alert' : undefined}>
      {icon ? (
        <Icon
          name={icon}
          size={40}
          color={tone === 'error' ? colors.error : colors.textSecondary}
        />
      ) : null}
      <Text variant="title" style={styles.centerText}>
        {title}
      </Text>
      {message ? (
        <Text tone="secondary" style={styles.centerText}>
          {message}
        </Text>
      ) : null}
      {actionLabel && onAction ? (
        <Button
          label={actionLabel}
          onPress={onAction}
          variant={tone === 'error' ? 'secondary' : 'primary'}
          style={styles.action}
        />
      ) : null}
      {secondaryActionLabel && onSecondaryAction ? (
        <Button
          label={secondaryActionLabel}
          onPress={onSecondaryAction}
          variant="ghost"
          style={styles.secondary}
        />
      ) : null}
    </View>
  );
}

/** Empty state: invite one clear action. */
export function EmptyState(props: StateProps) {
  return <StateView tone="neutral" icon="inbox" {...props} />;
}

/** Error state: say what happened and what to do next. */
export function ErrorState(props: StateProps) {
  return <StateView tone="error" icon="alert" {...props} />;
}

/** Loading state: skeletons only while data is genuinely being fetched. */
export function LoadingState({ label = 'Loading', message }: { label?: string; message?: string }) {
  return (
    <View style={styles.center} accessibilityRole="progressbar" accessibilityLabel={label}>
      <Text variant="label" tone="secondary">
        {label}
      </Text>
      <Skeleton width="60%" height={20} />
      <Skeleton width="80%" height={14} />
      <Skeleton width="50%" height={14} />
      {message ? (
        <Text tone="secondary" style={styles.centerText}>
          {message}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.md,
    padding: spacing.xl,
  },
  centerText: { textAlign: 'center', maxWidth: 480, flexShrink: 1 },
  action: { marginTop: spacing.sm, alignSelf: 'stretch' },
  secondary: { alignSelf: 'stretch' },
});
