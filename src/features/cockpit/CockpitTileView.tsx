import React from 'react';
import { ReadingTile } from '@/components';
import { fraction, outsideRange, rangeEndText } from '@/core/dashboard/gaugeRange';
import { useReading } from '@/core/telemetry/useReading';
import type { Reading } from '@/types/telemetry';
import { toDisplayReading } from '@/utils/readingDisplay';
import type { UnitSystem } from '@/utils/units';
import { waitingText, type CockpitTile } from './layout';

type Props = { tile: CockpitTile; connected: boolean; now: number; system: UnitSystem; width: number };

/** One live tile. It subscribes to its own sensor, so a fast value never re-renders the others. */
export function CockpitTileView({ tile, connected, now, system, width }: Props) {
  const { sensor, availability, style, range } = tile;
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

  // Placement is worked out in the sensor's own unit, before any display conversion.
  const value = typeof reading.value === 'number' ? reading.value : null;
  const drawn = style === 'tile' ? null : fraction(value, range);
  const rangeText =
    style === 'tile'
      ? undefined
      : {
          min: rangeEndText(sensor.unit, range.min, range, system),
          max: rangeEndText(sensor.unit, range.max, range, system),
        };
  const outside = style !== 'tile' && reading.status === 'live' && outsideRange(value, range);

  return (
    <ReadingTile
      label={sensor.label}
      reading={toDisplayReading(reading, system)}
      now={now}
      decimals={sensor.decimals}
      waiting={!unsupported && !latest ? waitingText(connected, availability) : undefined}
      style={{ width }}
      display={style}
      fill={drawn}
      rangeText={rangeText}
      note={outside ? 'Outside the gauge range' : null}
    />
  );
}
