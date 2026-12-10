import {
  activeLayout,
  activePage,
  addLayout,
  addPage,
  addTile,
  cleanName,
  duplicateLayout,
  fromLegacy,
  hasSensor,
  initialState,
  LIMITS,
  moveTile,
  moveTileToPage,
  movePage,
  newTile,
  removeLayout,
  removePage,
  removeTile,
  renameLayout,
  renamePage,
  repair,
  setActiveLayout,
  setActivePage,
  setTile,
  type DashboardState,
  type Result,
} from '@/core/dashboard/model';

let n = 0;
const id = (prefix: string) => `${prefix}${(n += 1)}`;
const must = (r: Result): DashboardState => {
  if (!r.ok) throw new Error(r.reason);
  return r.state;
};
const ids = (s: DashboardState) => activePage(s).tiles.map((t) => t.sensorId);

describe('tiles on the open page', () => {
  const start = initialState(id);

  it('adds a sensor once, in order, with plain defaults', () => {
    const s = must(addTile(must(addTile(start, 'engine.rpm')), 'temp.coolant'));
    expect(ids(s)).toEqual(['engine.rpm', 'temp.coolant']);
    expect(activePage(s).tiles[0]).toEqual({ sensorId: 'engine.rpm', size: 'normal', style: 'tile', range: null });
    expect(must(addTile(s, 'engine.rpm'))).toBe(s);
    expect(hasSensor(s, 'engine.rpm')).toBe(true);
  });

  it('refuses past the page limit and says why', () => {
    let s = start;
    for (let i = 0; i < LIMITS.tilesPerPage; i += 1) s = must(addTile(s, `s${i}`));
    const r = addTile(s, 'one.more');
    expect(r.ok).toBe(false);
    expect(!r.ok && r.reason).toMatch(/16 sensors/);
  });

  it('removes and moves without changing the input', () => {
    const s = must(addTile(must(addTile(must(addTile(start, 'a')), 'b')), 'c'));
    expect(ids(moveTile(s, 'b', -1))).toEqual(['b', 'a', 'c']);
    expect(ids(moveTile(s, 'a', -1))).toEqual(['a', 'b', 'c']);
    expect(ids(moveTile(s, 'c', 1))).toEqual(['a', 'b', 'c']);
    expect(ids(removeTile(s, 'b'))).toEqual(['a', 'c']);
    expect(ids(s)).toEqual(['a', 'b', 'c']);
  });

  it('changes style, size and range, and refuses an upside-down range', () => {
    const s = must(addTile(start, 'engine.rpm'));
    const t = must(setTile(s, 'engine.rpm', { style: 'gauge', size: 'wide', range: { min: 0, max: 7000 } }));
    expect(activePage(t).tiles[0]).toMatchObject({ style: 'gauge', size: 'wide', range: { min: 0, max: 7000 } });
    expect(setTile(s, 'engine.rpm', { range: { min: 10, max: 10 } }).ok).toBe(false);
    expect(setTile(s, 'engine.rpm', { range: { min: 5, max: 1 } }).ok).toBe(false);
    expect(setTile(s, 'engine.rpm', { range: { min: NaN, max: 1 } }).ok).toBe(false);
    expect(activePage(must(setTile(t, 'engine.rpm', { range: null }))).tiles[0]?.range).toBeNull();
  });
});

describe('pages', () => {
  it('adds pages, switches, and moves a tile with its settings to another page', () => {
    let s = must(addTile(initialState(id), 'engine.rpm'));
    s = must(setTile(s, 'engine.rpm', { style: 'gauge' }));
    const first = activePage(s).id;
    s = must(addPage(s, id));
    expect(activePage(s).name).toBe('Page 2');
    expect(ids(s)).toEqual([]);
    s = setActivePage(s, first);
    const second = activeLayout(s).pages[1]!.id;
    s = must(moveTileToPage(s, 'engine.rpm', second));
    expect(ids(s)).toEqual([]);
    s = setActivePage(s, second);
    expect(activePage(s).tiles[0]).toMatchObject({ sensorId: 'engine.rpm', style: 'gauge' });
  });

  it('will not move a tile onto a page that already shows it, or onto a full page', () => {
    let s = must(addTile(initialState(id), 'a'));
    const first = activePage(s).id;
    s = must(addPage(s, id));
    s = must(addTile(s, 'a'));
    const second = activePage(s).id;
    s = setActivePage(s, first);
    expect(moveTileToPage(s, 'a', second).ok).toBe(false);

    let full = initialState(id);
    for (let i = 0; i < LIMITS.tilesPerPage; i += 1) full = must(addTile(full, `f${i}`));
    const fullId = activePage(full).id;
    full = must(addPage(full, id));
    full = must(addTile(full, 'x'));
    expect(moveTileToPage(full, 'x', fullId).ok).toBe(false);
  });

  it('limits pages, renames with a clean name, reorders, and keeps at least one', () => {
    let s = initialState(id);
    for (let i = 1; i < LIMITS.pages; i += 1) s = must(addPage(s, id));
    expect(addPage(s, id).ok).toBe(false);

    const pageId = activePage(s).id;
    expect(activePage(must(renamePage(s, pageId, '  Track   day  '))).name).toBe('Track day');
    expect(renamePage(s, pageId, '   ').ok).toBe(false);

    const order = activeLayout(s).pages.map((p) => p.id);
    expect(activeLayout(movePage(s, order[0]!, 1)).pages.map((p) => p.id).slice(0, 2)).toEqual([order[1], order[0]]);
    expect(activeLayout(movePage(s, order[0]!, -1)).pages.map((p) => p.id)).toEqual(order);

    let one = initialState(id);
    expect(removePage(one, activePage(one).id).ok).toBe(false);
    one = must(addPage(one, id));
    const gone = activePage(one).id;
    const after = must(removePage(one, gone));
    expect(activeLayout(after).pages).toHaveLength(1);
    expect(activePage(after).id).not.toBe(gone);
  });
});

describe('layouts', () => {
  it('creates, switches, renames and removes layouts, keeping at least one', () => {
    let s = must(addTile(initialState(id), 'engine.rpm'));
    const main = s.activeLayoutId;
    s = must(addLayout(s, 'Track', id));
    expect(activeLayout(s).name).toBe('Track');
    expect(ids(s)).toEqual([]);
    expect(addLayout(s, '  ', id).ok).toBe(false);

    s = setActiveLayout(s, main);
    expect(ids(s)).toEqual(['engine.rpm']);
    expect(setActiveLayout(s, 'nope')).toBe(s);

    s = must(renameLayout(s, main, 'Daily'));
    expect(activeLayout(s).name).toBe('Daily');

    s = must(removeLayout(s, main));
    expect(s.layouts).toHaveLength(1);
    expect(activeLayout(s).name).toBe('Track');
    expect(removeLayout(s, s.activeLayoutId).ok).toBe(false);
  });

  it('limits how many layouts are kept', () => {
    let s = initialState(id);
    for (let i = 1; i < LIMITS.layouts; i += 1) s = must(addLayout(s, `L${i}`, id));
    expect(addLayout(s, 'Too many', id).ok).toBe(false);
    expect(duplicateLayout(s, s.activeLayoutId, id).ok).toBe(false);
  });

  it('duplicates a layout with new ids, so editing the copy leaves the original alone', () => {
    let s = must(addTile(initialState(id), 'engine.rpm'));
    const original = activeLayout(s);
    s = must(duplicateLayout(s, original.id, id));
    const copy = activeLayout(s);
    expect(copy.id).not.toBe(original.id);
    expect(copy.name).toBe('Main copy');
    expect(copy.pages[0]!.id).not.toBe(original.pages[0]!.id);
    s = removeTile(s, 'engine.rpm');
    expect(s.layouts.find((l) => l.id === original.id)!.pages[0]!.tiles).toHaveLength(1);
    expect(activePage(s).tiles).toHaveLength(0);
  });
});

describe('names and migration', () => {
  it('cleans names', () => {
    expect(cleanName('  a   b ')).toBe('a b');
    expect(cleanName('')).toBeNull();
    expect(cleanName('x'.repeat(60))).toHaveLength(LIMITS.nameLength);
  });

  it('moves the old cockpit list into the first layout, keeping order and width, dropping repeats', () => {
    const s = fromLegacy(['engine.rpm', 'temp.coolant', 'engine.rpm', 'vehicle.speed'], ['temp.coolant'], id);
    expect(s.layouts).toHaveLength(1);
    expect(activePage(s).tiles.map((t) => [t.sensorId, t.size])).toEqual([
      ['engine.rpm', 'normal'],
      ['temp.coolant', 'wide'],
      ['vehicle.speed', 'normal'],
    ]);
  });

  it('keeps no more than a page holds when migrating', () => {
    const many = Array.from({ length: 30 }, (_, i) => `s${i}`);
    expect(activePage(fromLegacy(many, [], id)).tiles).toHaveLength(LIMITS.tilesPerPage);
  });
});

describe('repair', () => {
  it('fixes duplicate ids, repeated sensors, bad ranges and missing active ids', () => {
    const broken: DashboardState = {
      version: 1,
      activeLayoutId: 'gone',
      layouts: [
        {
          id: 'L',
          name: '  ',
          activePageId: 'gone',
          pages: [
            { id: 'P', name: 'One', tiles: [newTile('a'), newTile('a'), { ...newTile('b'), range: { min: 9, max: 1 } }] },
            { id: 'P', name: 'Two', tiles: [] },
          ],
        },
        { id: 'L', name: 'Dupe', pages: [], activePageId: 'x' },
      ],
    };
    const fixed = repair(broken, id);
    const allIds = fixed.layouts.flatMap((l) => [l.id, ...l.pages.map((p) => p.id)]);
    expect(new Set(allIds).size).toBe(allIds.length);
    expect(fixed.layouts[0]!.name).toBe('Layout');
    expect(fixed.layouts[0]!.pages[0]!.tiles.map((t) => t.sensorId)).toEqual(['a', 'b']);
    expect(fixed.layouts[0]!.pages[0]!.tiles[1]!.range).toBeNull();
    expect(fixed.layouts[1]!.pages).toHaveLength(1);
    expect(fixed.activeLayoutId).toBe(fixed.layouts[0]!.id);
    expect(fixed.layouts[0]!.activePageId).toBe(fixed.layouts[0]!.pages[0]!.id);
  });

  it('gives a fresh layout when none are left, and keeps sensor ids this version does not know', () => {
    expect(repair({ version: 1, layouts: [], activeLayoutId: 'x' }, id).layouts).toHaveLength(1);
    const s = must(addTile(initialState(id), 'future.sensor'));
    expect(ids(repair(s, id))).toEqual(['future.sensor']);
  });

  it('caps more layouts, pages and tiles than the limits allow', () => {
    const big = initialState(id);
    const layout = big.layouts[0]!;
    const state: DashboardState = {
      ...big,
      layouts: Array.from({ length: 12 }, (_, i) => ({
        ...layout,
        id: `l${i}`,
        pages: Array.from({ length: 9 }, (_, j) => ({
          id: `p${i}-${j}`,
          name: `P${j}`,
          tiles: Array.from({ length: 30 }, (_, k) => newTile(`s${k}`)),
        })),
        activePageId: `p${i}-0`,
      })),
      activeLayoutId: 'l0',
    };
    const fixed = repair(state, id);
    expect(fixed.layouts).toHaveLength(LIMITS.layouts);
    expect(fixed.layouts[0]!.pages).toHaveLength(LIMITS.pages);
    expect(fixed.layouts[0]!.pages[0]!.tiles).toHaveLength(LIMITS.tilesPerPage);
  });
});
