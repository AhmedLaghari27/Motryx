import React, { useState } from 'react';
import { Alert, StyleSheet, View } from 'react-native';
import { Button, Text } from '@/components';
import { activeLayout, type DashboardState } from '@/core/dashboard/model';
import { useDashboardStore } from '@/state/dashboard.store';
import { spacing } from '@/theme/tokens';
import { NameEditor } from './NameEditor';

type Editing = null | 'newLayout' | 'renameLayout' | 'renamePage';

/** Saved layouts and pages: make, copy, rename, reorder and delete. Deleting always asks first. */
export function LayoutManager({ state }: { state: DashboardState }) {
  const store = useDashboardStore.getState;
  const layout = activeLayout(state);
  const page = layout.pages.find((p) => p.id === layout.activePageId) ?? layout.pages[0]!;
  const [editing, setEditing] = useState<Editing>(null);
  const pageIndex = layout.pages.findIndex((p) => p.id === page.id);

  const confirmDelete = (title: string, message: string, onConfirm: () => void) =>
    Alert.alert(title, message, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: onConfirm },
    ]);

  return (
    <View style={styles.wrap}>
      <Text variant="label" tone="secondary">
        Layout: {layout.name}
      </Text>
      {editing === 'newLayout' ? (
        <NameEditor
          label="New layout name"
          initial=""
          saveLabel="Create layout"
          onCancel={() => setEditing(null)}
          onSave={(name) => {
            store().addLayout(name);
            setEditing(null);
          }}
        />
      ) : editing === 'renameLayout' ? (
        <NameEditor
          label="Layout name"
          initial={layout.name}
          saveLabel="Save name"
          onCancel={() => setEditing(null)}
          onSave={(name) => {
            store().renameLayout(layout.id, name);
            setEditing(null);
          }}
        />
      ) : (
        <View style={styles.buttons}>
          <Button label="New layout" variant="secondary" onPress={() => setEditing('newLayout')} />
          <Button label="Duplicate layout" variant="secondary" onPress={() => store().duplicateLayout(layout.id)} />
          <Button label="Rename layout" variant="secondary" onPress={() => setEditing('renameLayout')} />
          <Button
            label="Delete layout"
            variant="destructive"
            disabled={state.layouts.length <= 1}
            onPress={() =>
              confirmDelete(
                `Delete ${layout.name}?`,
                'This layout and its pages are removed from this phone. Other layouts are not affected.',
                () => store().removeLayout(layout.id),
              )
            }
          />
        </View>
      )}

      <Text variant="label" tone="secondary">
        Page: {page.name}
      </Text>
      {editing === 'renamePage' ? (
        <NameEditor
          label="Page name"
          initial={page.name}
          saveLabel="Save name"
          onCancel={() => setEditing(null)}
          onSave={(name) => {
            store().renamePage(page.id, name);
            setEditing(null);
          }}
        />
      ) : (
        <View style={styles.buttons}>
          <Button label="Add page" variant="secondary" onPress={() => store().addPage()} />
          <Button label="Rename page" variant="secondary" onPress={() => setEditing('renamePage')} />
          <Button
            label="Move page earlier"
            variant="secondary"
            disabled={pageIndex <= 0}
            onPress={() => store().movePage(page.id, -1)}
          />
          <Button
            label="Move page later"
            variant="secondary"
            disabled={pageIndex === layout.pages.length - 1}
            onPress={() => store().movePage(page.id, 1)}
          />
          <Button
            label="Delete page"
            variant="destructive"
            disabled={layout.pages.length <= 1}
            onPress={() =>
              confirmDelete(`Delete ${page.name}?`, 'The sensors on this page are removed from it.', () =>
                store().removePage(page.id),
              )
            }
          />
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: spacing.sm },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
});
