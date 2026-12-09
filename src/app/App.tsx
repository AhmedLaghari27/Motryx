import React, { useEffect, useMemo, useState } from 'react';
import { DarkTheme, DefaultTheme, NavigationContainer } from '@react-navigation/native';
import { StatusBar } from 'expo-status-bar';
import * as SplashScreen from 'expo-splash-screen';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { useOnboardingStore } from '@/state/onboarding.store';
import { usePreferencesStore } from '@/state/preferences.store';
import { useVehicleStore } from '@/state/vehicle.store';
import { ThemeProvider, useTheme } from '@/theme/ThemeProvider';
import { RootNavigator } from './navigation';

// Called before React mounts so the native logo remains visible during startup.
void SplashScreen.preventAutoHideAsync().catch(console.warn);

function ThemedApp() {
  const [startupReady, setStartupReady] = useState(false);
  const [navigationReady, setNavigationReady] = useState(false);
  const { mode, colors } = useTheme();
  const hydrate = useOnboardingStore((s) => s.hydrate);
  const loadVehicles = useVehicleStore((s) => s.load);
  const hydratePreferences = usePreferencesStore((s) => s.hydrate);

  useEffect(() => {
    let mounted = true;
    const minimumDisplay = new Promise<void>((resolve) => setTimeout(resolve, 2000));
    // Keep the logo up for two seconds, or until initialization finishes if it takes longer.
    void Promise.allSettled([hydrate(), hydratePreferences(), loadVehicles(), minimumDisplay]).then(() => {
      if (mounted) setStartupReady(true);
    });
    return () => { mounted = false; };
  }, [hydrate, hydratePreferences, loadVehicles]);

  useEffect(() => {
    if (startupReady && navigationReady) SplashScreen.hide();
  }, [startupReady, navigationReady]);

  const navTheme = useMemo(() => {
    const base = mode === 'night' ? DarkTheme : DefaultTheme;
    return {
      ...base,
      colors: {
        ...base.colors,
        primary: colors.accent,
        background: colors.bg,
        card: colors.surface,
        text: colors.textPrimary,
        border: colors.border,
        notification: colors.error,
      },
    };
  }, [mode, colors]);

  return (
    <NavigationContainer theme={navTheme} onReady={() => setNavigationReady(true)}>
      <StatusBar style={mode === 'night' ? 'light' : 'dark'} />
      <RootNavigator />
    </NavigationContainer>
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <SafeAreaProvider>
        <ThemedApp />
      </SafeAreaProvider>
    </ThemeProvider>
  );
}
