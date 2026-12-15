import React from 'react';
import { useReducedMotion } from 'react-native-reanimated';
import { DriveScreen } from '@/features/drive/DriveScreen';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { Icon, LoadingState, Screen } from '@/components';
import { ConnectionScreen } from '@/features/connection/ConnectionScreen';
import { CockpitScreen } from '@/features/cockpit/CockpitScreen';
import { DiagnosticsScreen } from '@/features/diagnostics/DiagnosticsScreen';
import { PerformanceScreen } from '@/features/performance/PerformanceScreen';
import { GpsScreen } from '@/features/gps/GpsScreen';
import { GarageScreen } from '@/features/garage/GarageScreen';
import { VehicleFormScreen } from '@/features/garage/VehicleFormScreen';
import { LiveDataScreen } from '@/features/live-data/LiveDataScreen';
import { OnboardingScreen } from '@/features/onboarding/OnboardingScreen';
import { HealthScreen } from '@/features/health/HealthScreen';
import { MaintenanceFormScreen } from '@/features/health/MaintenanceFormScreen';
import { MaintenanceScreen } from '@/features/health/MaintenanceScreen';
import { TrendsScreen } from '@/features/health/TrendsScreen';
import { SessionDetailScreen } from '@/features/sessions/SessionDetailScreen';
import { SessionsScreen } from '@/features/sessions/SessionsScreen';
import { AdapterHelpScreen } from '@/features/settings/AdapterHelpScreen';
import { PrivacyScreen } from '@/features/settings/PrivacyScreen';
import { SettingsScreen } from '@/features/settings/SettingsScreen';
import { useOnboardingStore } from '@/state/onboarding.store';
import { useTheme } from '@/theme/ThemeProvider';
import { HeaderActions } from './HeaderActions';
import type { RootStackParamList, TabParamList } from './routes';

const Tab = createBottomTabNavigator<TabParamList>();
const Stack = createNativeStackNavigator<RootStackParamList>();

// Dev-only screen. Required lazily so release builds never register it.
const DesignPreviewScreen: React.ComponentType | null = __DEV__
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  ? require('@/dev/DesignPreviewScreen').default
  : null;
const AdapterSimulatorScreen: React.ComponentType | null = __DEV__
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  ? require('@/dev/AdapterSimulatorScreen').default
  : null;

function Tabs() {
  const { colors } = useTheme();
  return (
    <Tab.Navigator
      initialRouteName="Drive"
      screenOptions={{
        headerStyle: {
          backgroundColor: colors.bg,
          borderBottomWidth: 0,
          shadowOpacity: 0,
          elevation: 0,
        },
        headerTitleStyle: { color: colors.textPrimary, fontSize: 20, fontWeight: '700' },
        headerRight: () => <HeaderActions />,
        tabBarStyle: { backgroundColor: colors.surface, borderTopColor: colors.border },
        tabBarItemStyle: { minHeight: 48, paddingVertical: 4 },
        tabBarLabelPosition: 'below-icon',
        tabBarActiveBackgroundColor: colors.surfaceRaised,
        tabBarActiveTintColor: colors.accent,
        tabBarInactiveTintColor: colors.textSecondary,
        tabBarLabelStyle: { fontSize: 12, fontWeight: '600' },
      }}
    >
      <Tab.Screen
        name="Drive"
        component={DriveScreen}
        options={{
          headerShown: false,
          tabBarIcon: ({ color, size }) => <Icon name="drive" size={size} color={color} />,
        }}
      />
      <Tab.Screen
        name="LiveData"
        component={LiveDataScreen}
        options={{
          title: 'Live data',
          tabBarIcon: ({ color, size }) => <Icon name="live" size={size} color={color} />,
        }}
      />
      <Tab.Screen
        name="Cockpit"
        component={CockpitScreen}
        options={{
          tabBarIcon: ({ color, size }) => <Icon name="cockpit" size={size} color={color} />,
        }}
      />
      <Tab.Screen
        name="Diagnostics"
        component={DiagnosticsScreen}
        options={{
          tabBarButton: () => null,
          tabBarItemStyle: { display: 'none' },
          tabBarIcon: ({ color, size }) => <Icon name="diagnostics" size={size} color={color} />,
        }}
      />
      <Tab.Screen
        name="Speed"
        component={GpsScreen}
        options={{
          title: 'GPS Speed',
          tabBarButton: () => null,
          tabBarItemStyle: { display: 'none' },
          tabBarIcon: ({ color, size }) => <Icon name="gps" size={size} color={color} />,
        }}
      />
      <Tab.Screen
        name="Garage"
        component={GarageScreen}
        options={{
          tabBarIcon: ({ color, size }) => <Icon name="garage" size={size} color={color} />,
        }}
      />
      <Tab.Screen
        name="Settings"
        component={SettingsScreen}
        options={{
          tabBarIcon: ({ color, size }) => <Icon name="settings" size={size} color={color} />,
        }}
      />
    </Tab.Navigator>
  );
}

export function RootNavigator() {
  const reduce = useReducedMotion();
  const { colors } = useTheme();
  const status = useOnboardingStore((s) => s.status);

  // Brief hold while the saved first-run flag is read, so the intro never flashes for returning users.
  if (status === 'loading') {
    return (
      <Screen>
        <LoadingState label="Starting Motryx" />
      </Screen>
    );
  }

  return (
    <Stack.Navigator
      screenOptions={{
        headerStyle: { backgroundColor: colors.bg },
        headerTintColor: colors.textPrimary,
        headerShadowVisible: false,
        contentStyle: { backgroundColor: colors.bg },
        animation: reduce ? 'none' : 'fade',
      }}
    >
      {status === 'needed' ? (
        <Stack.Screen
          name="Onboarding"
          component={OnboardingScreen}
          options={{ headerShown: false, animation: reduce ? 'none' : 'fade' }}
        />
      ) : (
        <>
          <Stack.Screen name="Tabs" component={Tabs} options={{ headerShown: false }} />
          <Stack.Screen
            name="Performance"
            component={PerformanceScreen}
            options={{ title: 'Performance tests' }}
          />
          <Stack.Screen name="Settings" component={SettingsScreen} />
          <Stack.Screen
            name="Connection"
            component={ConnectionScreen}
            options={{ title: 'Adapter' }}
          />
          <Stack.Screen
            name="AdapterHelp"
            component={AdapterHelpScreen}
            options={{ title: 'Adapter help' }}
          />
          <Stack.Screen name="Privacy" component={PrivacyScreen} />
          <Stack.Screen
            name="Sessions"
            component={SessionsScreen}
            options={{ title: 'Recorded sessions' }}
          />
          <Stack.Screen
            name="SessionDetail"
            component={SessionDetailScreen}
            options={{ title: 'Session' }}
          />
          <Stack.Screen
            name="Health"
            component={HealthScreen}
            options={{ title: 'Vehicle health' }}
          />
          <Stack.Screen
            name="Trends"
            component={TrendsScreen}
            options={{ title: 'Sensor trends' }}
          />
          <Stack.Screen
            name="Maintenance"
            component={MaintenanceScreen}
            options={{ title: 'Maintenance' }}
          />
          <Stack.Screen
            name="MaintenanceForm"
            component={MaintenanceFormScreen}
            options={({ route }) => ({
              title: route.params.recordId ? 'Edit record' : 'Add record',
            })}
          />
          <Stack.Screen
            name="VehicleForm"
            component={VehicleFormScreen}
            options={({ route }) => ({
              title: route.params?.vehicleId ? 'Edit vehicle' : 'Add vehicle',
            })}
          />
          {DesignPreviewScreen ? (
            <Stack.Screen
              name="DesignPreview"
              component={DesignPreviewScreen}
              options={{ title: 'Design system' }}
            />
          ) : null}
          {AdapterSimulatorScreen ? (
            <Stack.Screen
              name="AdapterSimulator"
              component={AdapterSimulatorScreen}
              options={{ title: 'Adapter simulator' }}
            />
          ) : null}
        </>
      )}
    </Stack.Navigator>
  );
}
