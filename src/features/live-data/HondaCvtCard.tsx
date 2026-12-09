import React, { useCallback, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import { Button, Card, Text } from '@/components';
import { readHondaCvt, type CvtResult } from '@/core/obd/honda/cvt';
import { useConnectionStore } from '@/state/connection.store';
import { usePreferencesStore } from '@/state/preferences.store';
import { convertForDisplay, formatNumber } from '@/utils/units';

const MESSAGES = {
  unavailable: 'The transmission did not supply this reading.',
  malformed: 'The transmission reply was incomplete or unreadable.',
  'adapter-error': 'Could not read the transmission. Check the connection and try again.',
  'restore-failed': 'Reconnect the adapter before reading more data.',
  'protocol-unavailable': 'This Honda profile requires a 29-bit CAN connection. It is unavailable on the current connection.',
};

export function HondaCvtCard() {
  const manager = useConnectionStore((s) => s.manager);
  const protocol = useConnectionStore((s) => s.info?.protocolNumber ?? null);
  const system = usePreferencesStore((s) => s.prefs.unitSystem);
  const [enabled, setEnabled] = useState(false);
  const [result, setResult] = useState<CvtResult | null>(null);

  useFocusEffect(useCallback(() => {
    const client = manager?.getClient();
    if (!enabled || !client) return;
    let active = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    setResult(null);
    const update = async () => {
      const next = await readHondaCvt(client, protocol);
      if (next.status === 'restore-failed') await manager?.disconnect();
      if (!active) return;
      setResult(next);
      if (next.status === 'experimental') timer = setTimeout(() => void update(), 30_000);
      else setEnabled(false);
    };
    void update();
    return () => {
      active = false;
      clearTimeout(timer);
      setResult((previous) => previous?.status === 'experimental' ? null : previous);
    };
  }, [enabled, manager, protocol]));

  const reading = result?.status === 'experimental' ? convertForDisplay('°C', result.celsius, system) : null;
  return (
    <Card>
      <Text variant="label">Honda Civic · CVT fluid temperature</Text>
      <Text variant="caption" tone="warn">Experimental — not yet verified for the Pakistan Oriel. Compare with a trusted scanner before relying on it.</Text>
      {reading ? <Text variant="title" numeric>{formatNumber(reading.value, 0)} {reading.unit} · unverified</Text> : null}
      {result && result.status !== 'experimental' ? <Text variant="caption">{MESSAGES[result.status]}</Text> : null}
      {enabled ? <Text variant="caption" tone="secondary">{result ? 'Updates every 30 seconds while this tab is open.' : 'Reading transmission…'}</Text> : null}
      <Button
        label={enabled ? 'Stop CVT reading' : 'Try Honda Civic CVT reading'}
        variant="secondary"
        disabled={!manager}
        onPress={() => { setResult(null); setEnabled((value) => !value); }}
      />
    </Card>
  );
}
