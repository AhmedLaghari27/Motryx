import React from 'react';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RootStackParamList } from '@/app/routes';
import { EmptyState, Screen } from '@/components';

export function CockpitScreen() {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  return (
    <Screen>
      <EmptyState
        icon="cockpit"
        actionLabel="Connect adapter"
        onAction={() => navigation.navigate('Connection')}
        title="No sensors on your cockpit yet"
        message="Connect an adapter, then add sensors from Live Data."
      />
    </Screen>
  );
}
