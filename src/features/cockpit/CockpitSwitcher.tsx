import React from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { Chip, Text } from '@/components';
import { activeLayout, type DashboardState } from '@/core/dashboard/model';
import { useDashboardStore } from '@/state/dashboard.store';
import { spacing } from '@/theme/tokens';

/** Chips for the saved layouts (when there is more than one) and the pages of the open layout. */
export function CockpitSwitcher({ state, alwaysShow = false }: { state: DashboardState; alwaysShow?: boolean }) {
  const setActiveLayout = useDashboardStore((s) => s.setActiveLayout);
  const setActivePage = useDashboardStore((s) => s.setActivePage);
  const layout = activeLayout(state);
  const showLayouts = alwaysShow || state.layouts.length > 1;
  const showPages = alwaysShow || layout.pages.length > 1;
  if (!showLayouts && !showPages) return null;

  return (
    <View style={styles.wrap}>
      {showLayouts ? (
        <Row title="Layout">
          {state.layouts.map((l) => (
            <Chip key={l.id} label={l.name} selected={l.id === layout.id} onPress={() => setActiveLayout(l.id)} />
          ))}
        </Row>
      ) : null}
      {showPages ? (
        <Row title="Page">
          {layout.pages.map((p) => (
            <Chip key={p.id} label={p.name} selected={p.id === layout.activePageId} onPress={() => setActivePage(p.id)} />
          ))}
        </Row>
      ) : null}
    </View>
  );
}

function Row({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={styles.row}>
      <Text variant="label" tone="secondary" style={styles.title}>
        {title}
      </Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
        {children}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: spacing.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  title: { width: 52 },
  chips: { gap: spacing.sm, alignItems: 'center' },
});
