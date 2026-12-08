import React from 'react';
import { Card, Screen, Text } from '@/components';
import { PRIVACY_ITEMS } from './privacyContent';

export function PrivacyScreen() {
  return (
    <Screen scroll>
      {PRIVACY_ITEMS.map((item) => (
        <Card key={item.title}>
          <Text variant="title">{item.title}</Text>
          <Text tone="secondary">{item.body}</Text>
        </Card>
      ))}
    </Screen>
  );
}
