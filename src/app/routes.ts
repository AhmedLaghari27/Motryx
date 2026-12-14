import type { NavigatorScreenParams } from '@react-navigation/native';

export type TabParamList = {
  Drive: undefined;
  Settings: undefined;
  Cockpit: undefined;
  LiveData: undefined;
  Diagnostics: undefined;
  Speed: undefined;
  Garage: undefined;
};

export type RootStackParamList = {
  Onboarding: undefined;
  Tabs: NavigatorScreenParams<TabParamList> | undefined;
  Performance: undefined;
  Settings: undefined;
  Connection: undefined;
  AdapterHelp: undefined;
  Privacy: undefined;
  Sessions: undefined;
  SessionDetail: { sessionId: string };
  VehicleForm: { vehicleId?: string } | undefined;
  DesignPreview: undefined;
  Health: { vehicleId?: string } | undefined;
  Trends: { vehicleId: string };
  Maintenance: { vehicleId: string };
  MaintenanceForm: { vehicleId: string; recordId?: string };
  AdapterSimulator: undefined;
};
