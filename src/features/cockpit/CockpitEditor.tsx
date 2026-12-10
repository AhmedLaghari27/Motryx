import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from '@/components';
import { activeLayout, activePage, type DashboardState } from '@/core/dashboard/model';
import { useDashboardStore } from '@/state/dashboard.store';
import { spacing } from '@/theme/tokens';
import type { UnitSystem } from '@/utils/units';
import { CockpitSwitcher } from './CockpitSwitcher';
import { LayoutManager } from './LayoutManager';
import type { CockpitTile } from './layout';
import { TileSettings } from './TileSettings';

/**
 * Arrange the cockpit with buttons: every action is a labelled control, so nothing depends on
 * dragging and everything works with a screen reader.
 */
export function CockpitEditor({ tiles, state, system }: { tiles: CockpitTile[]; state: DashboardState; system: UnitSystem }) {
  const notice = useDashboardStore((s) => s.notice);
  const saveFailed = useDashboardStore((s) => s.saveFailed);
  const layout = activeLayout(state);
  const page = activePage(state);
  const otherPages = layout.pages.filter((p) => p.id !== page.id);
  const hidden = page.tiles.length - tiles.length;

  return (
    <View style={styles.wrap}>
      {notice ? (
        <Text tone="warn" accessibilityLiveRegion="polite">
          {notice}
        </Text>
      ) : null}
      {saveFailed ? <Text tone="error">Could not save your layouts. Changes may be lost when the app closes.</Text> : null}

      <CockpitSwitcher state={state} alwaysShow />
      <LayoutManager state={state} />

      <Text variant="label" tone="secondary">
        Sensors on {page.name}
      </Text>
      {tiles.length === 0 ? (
        <Text tone="secondary">No sensors on this page yet. Open Live Data and tap + to add some here.</Text>
      ) : (
        tiles.map((tile) => <TileSettings key={tile.sensor.id} tile={tile} otherPages={otherPages} system={system} />)
      )}
      {hidden > 0 ? (
        <Text variant="caption" tone="secondary">
          {hidden} saved {hidden === 1 ? 'sensor is' : 'sensors are'} not known to this version of Motryx and not shown.
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({ wrap: { gap: spacing.md } });
