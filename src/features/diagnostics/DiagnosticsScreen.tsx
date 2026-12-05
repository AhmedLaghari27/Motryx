import React from 'react';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RootStackParamList } from '@/app/routes';
import { EmptyState, Screen } from '@/components';

export function DiagnosticsScreen() {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  return (
    <Screen>
      <EmptyState
        icon="diagnostics"
        actionLabel="Connect adapter"
        onAction={() => navigation.navigate('Connection')}
        title="Connect to read fault codes"
        message="Once connected, Motryx shows stored and pending codes your vehicle reports."
      />
    </Screen>
  );
}
