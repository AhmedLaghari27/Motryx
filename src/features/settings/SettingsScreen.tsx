import React from 'react';
import { StyleSheet, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RootStackParamList } from '@/app/routes';
import { Button, Card, Screen, Text } from '@/components';
import { DataSection } from './DataSection';
import { APP_VERSION } from './appInfo';
import { POLL_SPEEDS, type PollSpeed } from '@/core/obd/polling/pollConfig';
import { PermissionsSection } from '@/features/permissions/PermissionsSection';
import { useOnboardingStore } from '@/state/onboarding.store';
import { usePreferencesStore } from '@/state/preferences.store';
import { useTheme } from '@/theme/ThemeProvider';
import { spacing } from '@/theme/tokens';

export function SettingsScreen() {
  const { mode, setMode } = useTheme();
  const reopenOnboarding = useOnboardingStore((s) => s.reopen);
  const unitSystem = usePreferencesStore((s) => s.prefs.unitSystem);
  const setUnitSystem = usePreferencesStore((s) => s.setUnitSystem);
  const pollSpeed = usePreferencesStore((s) => s.prefs.pollSpeed);
  const setPollSpeed = usePreferencesStore((s) => s.setPollSpeed);
  const keepCodeHistory = usePreferencesStore((s) => s.prefs.keepCodeHistory);
  const setKeepCodeHistory = usePreferencesStore((s) => s.setKeepCodeHistory);
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();

  return (
    <Screen scroll>
      <Text variant="title">Vehicle tools</Text>
      <Card>
        <Button
          label="Diagnostics"
          variant="secondary"
          onPress={() => navigation.navigate('Tabs', { screen: 'Diagnostics' })}
        />
        <Button
          label="GPS Speed"
          variant="secondary"
          onPress={() => navigation.navigate('Tabs', { screen: 'Speed' })}
        />
        <Button
          label="Performance tests"
          variant="secondary"
          onPress={() => navigation.navigate('Performance')}
        />
        <Button
          label="Vehicle health"
          variant="secondary"
          onPress={() => navigation.navigate('Health')}
        />
      </Card>
      <Text variant="title">Appearance</Text>
      <Card>
        <Text tone="secondary">
          Night is easier on the eyes after dark. Daylight has stronger contrast for bright sun.
        </Text>
        <View style={styles.row}>
          <Button
            label="Night"
            variant={mode === 'night' ? 'primary' : 'secondary'}
            onPress={() => setMode('night')}
            style={styles.flex}
          />
          <Button
            label="Daylight"
            variant={mode === 'daylight' ? 'primary' : 'secondary'}
            onPress={() => setMode('daylight')}
            style={styles.flex}
          />
        </View>
      </Card>

      <Text variant="title">Units</Text>
      <Card>
        <Text tone="secondary">Metric shows °C, km/h and kPa. Imperial shows °F, mph and psi.</Text>
        <View style={styles.row}>
          <Button
            label="Metric"
            variant={unitSystem === 'metric' ? 'primary' : 'secondary'}
            onPress={() => setUnitSystem('metric')}
            style={styles.flex}
          />
          <Button
            label="Imperial"
            variant={unitSystem === 'imperial' ? 'primary' : 'secondary'}
            onPress={() => setUnitSystem('imperial')}
            style={styles.flex}
          />
        </View>
      </Card>

      <Text variant="title">Update speed</Text>
      <Card>
        <Text tone="secondary">{SPEED_TEXT[pollSpeed]}</Text>
        <View style={styles.row}>
          {SPEEDS.map((speed) => (
            <Button
              key={speed}
              label={SPEED_LABEL[speed]}
              variant={pollSpeed === speed ? 'primary' : 'secondary'}
              onPress={() => setPollSpeed(speed)}
              style={styles.flex}
            />
          ))}
        </View>
      </Card>

      <Text variant="title">Fault code history</Text>
      <Card>
        <Text tone="secondary">
          {keepCodeHistory
            ? 'Each time you read fault codes, Motryx keeps the codes, the date and the vehicle on this phone, so you can see which ones come back. Turning this off does not delete what is already saved.'
            : 'Readings are shown but not kept. Nothing new is added to the history. What is already saved stays until you delete it from the vehicle health screen.'}
        </Text>
        <View style={styles.row}>
          <Button
            label="Keep history"
            variant={keepCodeHistory ? 'primary' : 'secondary'}
            onPress={() => setKeepCodeHistory(true)}
            style={styles.flex}
          />
          <Button
            label="Do not keep"
            variant={keepCodeHistory ? 'secondary' : 'primary'}
            onPress={() => setKeepCodeHistory(false)}
            style={styles.flex}
          />
        </View>
      </Card>

      <PermissionsSection />

      <Text variant="title">Help and privacy</Text>
      <Button
        label="Adapter help"
        variant="secondary"
        onPress={() => navigation.navigate('AdapterHelp')}
      />
      <Button label="Privacy" variant="secondary" onPress={() => navigation.navigate('Privacy')} />

      <DataSection />

      <Text variant="title">About</Text>
      <Card>
        <Text tone="secondary">Review what Motryx needs, and the safety and privacy notes.</Text>
        <Button
          label="Replay welcome"
          variant="secondary"
          onPress={() => void reopenOnboarding()}
        />
        <Text variant="caption" tone="secondary">
          Motryx version {APP_VERSION}
        </Text>
      </Card>

      {__DEV__ ? (
        <>
          <Text variant="title">Developer</Text>
          <Button
            label="Design system preview"
            variant="secondary"
            onPress={() => navigation.navigate('DesignPreview')}
          />
          <Button
            label="Adapter simulator"
            variant="secondary"
            onPress={() => navigation.navigate('AdapterSimulator')}
          />
        </>
      ) : null}
    </Screen>
  );
}

const SPEEDS = Object.keys(POLL_SPEEDS) as PollSpeed[];
const SPEED_LABEL: Record<PollSpeed, string> = { gentle: 'Gentle', normal: 'Normal', fast: 'Fast' };
const SPEED_TEXT: Record<PollSpeed, string> = {
  gentle: 'Asks the car less often. Gentler on slow adapters, but values update more slowly.',
  normal: 'The tested default. A good balance for most adapters and cars.',
  fast: 'Asks more often for smoother values. Some adapters cannot keep up and show more gaps.',
};

const styles = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md },
  flex: { flex: 1, minWidth: 120 },
});
