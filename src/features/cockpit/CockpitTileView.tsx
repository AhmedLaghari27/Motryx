import React from 'react';
import { ReadingTile } from '@/components';
import { useReading } from '@/core/telemetry/useReading';
import type { Reading } from '@/types/telemetry';
import { toDisplayReading } from '@/utils/readingDisplay';
import type { UnitSystem } from '@/utils/units';
import { waitingText, type CockpitTile } from './layout';

type Props = { tile: CockpitTile; connected: boolean; now: number; system: UnitSystem; width: number };

/** One live tile. It subscribes to its own sensor, so a fast value never re-renders the others. */
export function CockpitTileView({ tile, connected, now, system, width }: Props) {
  const { sensor, availability } = tile;
  const latest = useReading(sensor.id);

  const unsupported = availability === 'unsupported';
  const reading: Reading =
    !unsupported && latest
      ? latest
      : {
          sensorId: sensor.id,
          value: null,
          unit: sensor.unit,
          status: unsupported ? 'unsupported' : 'unknown',
          source: sensor.source,
          timestamp: null,
        };

  return (
    <ReadingTile
      label={sensor.label}
      reading={toDisplayReading(reading, system)}
      now={now}
      decimals={sensor.decimals}
      waiting={!unsupported && !latest ? waitingText(connected, availability) : undefined}
      style={{ width }}
    />
  );
}
