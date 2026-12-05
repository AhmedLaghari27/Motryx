import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { Button, Card, ConnectionBadge, Screen, Text } from '@/components';
import { describeAdapterError, mapTransportError, type AdapterError } from '@/core/obd/adapter/errors';
import type { ConnectionManager } from '@/core/obd/adapter/ConnectionManager';
import { startBleScan, type FoundDevice } from '@/core/obd/transports/bleScanner';
import { getBleManager } from '@/core/obd/transports/native';
import { PermissionGate } from '@/features/permissions/PermissionGate';
import { activateRealAdapter } from '@/state/adapter';
import { useConnectionStore } from '@/state/connection.store';
import { usePreferencesStore } from '@/state/preferences.store';
import { spacing } from '@/theme/tokens';

const SCAN_MS = 15000;

export function ConnectionScreen() {
  return (
    <PermissionGate kind="bluetooth">
      <AdapterPicker />
    </PermissionGate>
  );
}

function AdapterPicker() {
  const state = useConnectionStore((s) => s.state);
  const target = useConnectionStore((s) => s.target);
  const info = useConnectionStore((s) => s.info);
  const connectionError = useConnectionStore((s) => s.error);
  const lastAdapter = usePreferencesStore((s) => s.prefs.lastAdapter);

  const [devices, setDevices] = useState<FoundDevice[]>([]);
  const [scanning, setScanning] = useState(false);
  const [scanError, setScanError] = useState<AdapterError | null>(null);
  const [unavailable, setUnavailable] = useState(false);
  const stopRef = useRef<(() => void) | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const scanId = useRef(0);
  const scanManager = useRef<ConnectionManager | null>(null);

  const stopScan = useCallback(() => {
    scanId.current += 1;
    if (timerRef.current) clearTimeout(timerRef.current);
    stopRef.current?.();
    stopRef.current = null;
    scanManager.current?.setScanning(false);
    setScanning(false);
  }, []);

  useEffect(() => stopScan, [stopScan]); // leaving the screen stops the radio

  const scan = async () => {
    const manager = activateRealAdapter();
    const ble = getBleManager();
    if (!manager || !ble) {
      setUnavailable(true);
      return;
    }
    stopScan();
    const mine = scanId.current;
    scanManager.current = manager;
    setDevices([]);
    setScanError(null);
    setScanning(true);
    manager.setScanning(true);
    try {
      const stop = await startBleScan(ble, setDevices, (error) => {
        stopScan();
        setScanError(mapTransportError(error));
      });
      if (mine !== scanId.current) {
        stop(); // cancelled while Bluetooth was being checked
        return;
      }
      stopRef.current = stop;
      timerRef.current = setTimeout(stopScan, SCAN_MS);
    } catch (error) {
      stopScan();
      setScanError(mapTransportError(error));
    }
  };

  const connect = (id: string, name: string | null) => {
    stopScan();
    setScanError(null);
    const manager = activateRealAdapter();
    if (!manager) {
      setUnavailable(true);
      return;
    }
    void manager.connect({ id, name, kind: 'ble' });
  };

  const disconnect = () => void activateRealAdapter()?.disconnect();

  const active = ['connecting', 'initializing', 'connected', 'reconnecting'].includes(state);
  const error = scanError ?? connectionError;
  const copy = error ? describeAdapterError(error.code) : null;

  if (unavailable) {
    return (
      <Screen>
        <Text variant="title">This build has no Bluetooth</Text>
        <Text tone="secondary">
          Expo Go cannot talk to an adapter. Install the Motryx development build, then try again.
        </Text>
      </Screen>
    );
  }

  return (
    <Screen scroll>
      <ConnectionBadge />

      {active ? (
        <Card>
          <Text variant="title">{target?.name ?? 'Unnamed adapter'}</Text>
          {info ? (
            <Text tone="secondary">
              {info.version ?? 'Unknown adapter'} · {info.protocolName ?? 'Protocol unknown'}
            </Text>
          ) : (
            <Text tone="secondary">The first connection to a car can take up to 20 seconds.</Text>
          )}
          <Button label={state === 'connected' ? 'Disconnect' : 'Cancel'} variant="secondary" onPress={disconnect} />
        </Card>
      ) : null}

      {copy ? (
        <Card>
          <Text tone="error">{copy.title}</Text>
          <Text tone="secondary">{copy.message}</Text>
          {error?.message ? (
            <Text variant="caption" tone="secondary" selectable>
              Detail: {error.message}
            </Text>
          ) : null}
        </Card>
      ) : null}

      {!active ? (
        <>
          <Text tone="secondary">
            Plug a Bluetooth LE (BLE) adapter into the car and turn the ignition on. Pick it here, not in
            your phone’s Bluetooth settings.
          </Text>
          {lastAdapter ? (
            <Button
              label={`Reconnect to ${lastAdapter.name ?? 'last adapter'}`}
              onPress={() => connect(lastAdapter.id, lastAdapter.name)}
            />
          ) : null}
          <Button
            label={scanning ? 'Stop scanning' : 'Scan for adapters'}
            variant={lastAdapter || scanning ? 'secondary' : 'primary'}
            onPress={scanning ? stopScan : () => void scan()}
          />
          <View style={styles.list}>
            {devices.map((d) => (
              <Card key={d.id}>
                <Text variant="title">{d.name}</Text>
                <Text variant="caption" tone="secondary" numeric>
                  {d.likelyAdapter ? 'Looks like an OBD adapter' : 'May not be an adapter'}
                  {d.rssi === null ? '' : ` · signal ${d.rssi} dBm`}
                </Text>
                <Button
                  label="Connect"
                  accessibilityLabel={`Connect to ${d.name}`}
                  variant="secondary"
                  onPress={() => connect(d.id, d.name)}
                />
              </Card>
            ))}
          </View>
          {scanning && devices.length === 0 ? <Text tone="secondary">Looking for adapters…</Text> : null}
          <Text variant="caption" tone="secondary">
            Not listed? Classic Bluetooth and Wi-Fi adapters are not supported yet.
            {Platform.OS === 'android' ? ' On Android 11 or older, turn Location on to scan.' : ''}
          </Text>
        </>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({ list: { gap: spacing.md } });
