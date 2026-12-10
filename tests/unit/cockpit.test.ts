import type { VehicleCapabilities } from '@/core/obd/discovery/capabilities';
import { buildTiles, columnsFor, tileWidth, waitingText } from '@/features/cockpit/layout';
import { newTile } from '@/core/dashboard/model';
import { moveId } from '@/utils/lists';

const capabilities: VehicleCapabilities = {
  discoveredAt: 1,
  supportedPids: [0x0c],
  highestRangeBase: 0,
  complete: true,
};

describe('cockpit tiles', () => {
  it('keeps saved order and width, and skips unknown ids', () => {
    const tiles = buildTiles([newTile('temp.coolant'), newTile('gone.sensor'), { ...newTile('engine.rpm'), size: 'wide' }], capabilities);
    expect(tiles.map((t) => [t.sensor.id, t.wide])).toEqual([
      ['temp.coolant', false],
      ['engine.rpm', true],
    ]);
  });

  it('marks what this car does and does not support', () => {
    const [coolant, rpm] = buildTiles([newTile('temp.coolant'), newTile('engine.rpm')], capabilities);
    expect(coolant?.availability).toBe('unsupported');
    expect(rpm?.availability).toBe('supported');
  });

  it('claims nothing before discovery', () => {
    expect(buildTiles([newTile('engine.rpm')], null)[0]?.availability).toBeNull();
  });

  it('says why there is no reading yet', () => {
    expect(waitingText(false, null)).toBe('Not connected');
    expect(waitingText(true, null)).toBe('Checking supported sensors');
    expect(waitingText(true, 'unknown')).toBe('Support unknown for this car');
    expect(waitingText(true, 'supported')).toBe('Waiting for the first reading');
  });
});

describe('arranging', () => {
  const list = ['a', 'b', 'c'];

  it('moves a sensor one step without changing the input', () => {
    expect(moveId(list, 'b', -1)).toEqual(['b', 'a', 'c']);
    expect(moveId(list, 'b', 1)).toEqual(['a', 'c', 'b']);
    expect(list).toEqual(['a', 'b', 'c']);
  });

  it('does nothing at the ends or for a missing id', () => {
    expect(moveId(list, 'a', -1)).toEqual(list);
    expect(moveId(list, 'c', 1)).toEqual(list);
    expect(moveId(list, 'z', 1)).toEqual(list);
  });

  it('uses two columns in portrait and four when wide', () => {
    expect(columnsFor(360)).toBe(2);
    expect(columnsFor(800)).toBe(4);
    expect(tileWidth(332, false, 12)).toBe(160);
    expect(tileWidth(332, true, 12)).toBe(332);
    expect(tileWidth(836, false, 12)).toBe(200);
    expect(tileWidth(836, true, 12)).toBe(412);
  });
});
