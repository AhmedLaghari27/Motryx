import React from 'react';
import { Card, Screen, Text } from '@/components';
import { HELP_TOPICS } from './helpContent';

export function AdapterHelpScreen() {
  return (
    <Screen scroll>
      {HELP_TOPICS.map((topic) => (
        <Card key={topic.id}>
          <Text variant="title">{topic.title}</Text>
          {topic.steps.map((step) => (
            <Text key={step} tone="secondary">
              • {step}
            </Text>
          ))}
        </Card>
      ))}
    </Screen>
  );
}
