/**
 * The cockpit dashboard as data: saved layouts, each with pages, each page a list of tiles.
 * Everything here is pure. The store keeps the state and the repository keeps it on the phone.
 * Operations never mutate; an operation that cannot be done says why instead of silently doing nothing.
 */

export type TileStyle = 'tile' | 'gauge' | 'bar';
export type TileSize = 'normal' | 'wide';
/** Gauge range in the sensor's canonical (metric) unit. Null means the default range for that sensor. */
export type TileRange = { min: number; max: number };

export type TileConfig = {
  sensorId: string;
  size: TileSize;
  style: TileStyle;
  range: TileRange | null;
};

export type Page = { id: string; name: string; tiles: TileConfig[] };
export type Layout = { id: string; name: string; pages: Page[]; activePageId: string };
export type DashboardState = { version: 1; layouts: Layout[]; activeLayoutId: string };

/** Limits keep polling affordable (every tile on the open page is asked for) and the editor usable. */
export const LIMITS = { layouts: 8, pages: 6, tilesPerPage: 16, nameLength: 24 } as const;

export type Result = { ok: true; state: DashboardState } | { ok: false; reason: string };
export type IdMaker = (prefix: string) => string;

const ok = (state: DashboardState): Result => ({ ok: true, state });
const fail = (reason: string): Result => ({ ok: false, reason });

export const newTile = (sensorId: string): TileConfig => ({ sensorId, size: 'normal', style: 'tile', range: null });

/** Trimmed, single-spaced and cut to length. Null when nothing is left. */
export function cleanName(name: string): string | null {
  const text = name.replace(/\s+/g, ' ').trim().slice(0, LIMITS.nameLength).trim();
  return text.length > 0 ? text : null;
}

export function initialState(newId: IdMaker, tiles: TileConfig[] = []): DashboardState {
  const page: Page = { id: newId('page'), name: 'Page 1', tiles };
  const layout: Layout = { id: newId('layout'), name: 'Main', pages: [page], activePageId: page.id };
  return { version: 1, layouts: [layout], activeLayoutId: layout.id };
}

/** What the cockpit looked like before layouts: one list of sensors, some double width. */
export function fromLegacy(dashboard: readonly string[], wide: readonly string[], newId: IdMaker): DashboardState {
  const seen = new Set<string>();
  const tiles = dashboard.flatMap((id) => {
    if (seen.has(id)) return [];
    seen.add(id);
    return [{ ...newTile(id), size: wide.includes(id) ? ('wide' as const) : ('normal' as const) }];
  });
  return initialState(newId, tiles.slice(0, LIMITS.tilesPerPage));
}

export function activeLayout(state: DashboardState): Layout {
  return state.layouts.find((l) => l.id === state.activeLayoutId) ?? (state.layouts[0] as Layout);
}

export function activePage(state: DashboardState): Page {
  const layout = activeLayout(state);
  return layout.pages.find((p) => p.id === layout.activePageId) ?? (layout.pages[0] as Page);
}

export const hasSensor = (state: DashboardState, sensorId: string) =>
  activePage(state).tiles.some((t) => t.sensorId === sensorId);

/** Replaces the active layout. */
function withLayout(state: DashboardState, change: (layout: Layout) => Layout): DashboardState {
  const current = activeLayout(state);
  return { ...state, layouts: state.layouts.map((l) => (l.id === current.id ? change(l) : l)) };
}

/** Replaces the active page of the active layout. */
function withPage(state: DashboardState, change: (page: Page) => Page): DashboardState {
  return withLayout(state, (layout) => ({
    ...layout,
    pages: layout.pages.map((p) => (p.id === activePage(state).id ? change(p) : p)),
  }));
}

function swap<T>(list: readonly T[], index: number, step: -1 | 1): T[] {
  const next = [...list];
  const other = next[index + step];
  const self = next[index];
  if (index < 0 || other === undefined || self === undefined) return next;
  next[index + step] = self;
  next[index] = other;
  return next;
}

// ---- tiles on the active page ----------------------------------------------------------------

export function addTile(state: DashboardState, sensorId: string): Result {
  const page = activePage(state);
  if (page.tiles.some((t) => t.sensorId === sensorId)) return ok(state);
  if (page.tiles.length >= LIMITS.tilesPerPage) {
    return fail(`A page holds up to ${LIMITS.tilesPerPage} sensors. Remove one or use another page.`);
  }
  return ok(withPage(state, (p) => ({ ...p, tiles: [...p.tiles, newTile(sensorId)] })));
}

export function removeTile(state: DashboardState, sensorId: string): DashboardState {
  return withPage(state, (p) => ({ ...p, tiles: p.tiles.filter((t) => t.sensorId !== sensorId) }));
}

export function moveTile(state: DashboardState, sensorId: string, step: -1 | 1): DashboardState {
  return withPage(state, (p) => ({
    ...p,
    tiles: swap(
      p.tiles,
      p.tiles.findIndex((t) => t.sensorId === sensorId),
      step,
    ),
  }));
}

/** Moves a tile, with its settings, to the end of another page of the same layout. */
export function moveTileToPage(state: DashboardState, sensorId: string, pageId: string): Result {
  const layout = activeLayout(state);
  const from = activePage(state);
  const to = layout.pages.find((p) => p.id === pageId);
  const tile = from.tiles.find((t) => t.sensorId === sensorId);
  if (!to || !tile || to.id === from.id) return ok(state);
  if (to.tiles.some((t) => t.sensorId === sensorId)) return fail(`${to.name} already shows this sensor.`);
  if (to.tiles.length >= LIMITS.tilesPerPage) return fail(`${to.name} is full.`);
  return ok(
    withLayout(state, (l) => ({
      ...l,
      pages: l.pages.map((p) =>
        p.id === from.id
          ? { ...p, tiles: p.tiles.filter((t) => t.sensorId !== sensorId) }
          : p.id === to.id
            ? { ...p, tiles: [...p.tiles, tile] }
            : p,
      ),
    })),
  );
}

export function validRange(range: TileRange): boolean {
  return Number.isFinite(range.min) && Number.isFinite(range.max) && range.min < range.max;
}

export function setTile(
  state: DashboardState,
  sensorId: string,
  patch: Partial<Pick<TileConfig, 'size' | 'style' | 'range'>>,
): Result {
  if (patch.range && !validRange(patch.range)) return fail('The top of the range must be above the bottom.');
  return ok(
    withPage(state, (p) => ({
      ...p,
      tiles: p.tiles.map((t) => (t.sensorId === sensorId ? { ...t, ...patch } : t)),
    })),
  );
}

// ---- pages of the active layout ---------------------------------------------------------------

export function setActivePage(state: DashboardState, pageId: string): DashboardState {
  const layout = activeLayout(state);
  if (!layout.pages.some((p) => p.id === pageId) || layout.activePageId === pageId) return state;
  return withLayout(state, (l) => ({ ...l, activePageId: pageId }));
}

export function addPage(state: DashboardState, newId: IdMaker): Result {
  const layout = activeLayout(state);
  if (layout.pages.length >= LIMITS.pages) return fail(`A layout holds up to ${LIMITS.pages} pages.`);
  const page: Page = { id: newId('page'), name: `Page ${layout.pages.length + 1}`, tiles: [] };
  return ok(withLayout(state, (l) => ({ ...l, pages: [...l.pages, page], activePageId: page.id })));
}

export function renamePage(state: DashboardState, pageId: string, name: string): Result {
  const clean = cleanName(name);
  if (!clean) return fail('Give the page a name.');
  return ok(
    withLayout(state, (l) => ({ ...l, pages: l.pages.map((p) => (p.id === pageId ? { ...p, name: clean } : p)) })),
  );
}

export function removePage(state: DashboardState, pageId: string): Result {
  const layout = activeLayout(state);
  if (layout.pages.length <= 1) return fail('A layout needs at least one page.');
  const index = layout.pages.findIndex((p) => p.id === pageId);
  if (index === -1) return ok(state);
  const pages = layout.pages.filter((p) => p.id !== pageId);
  const activePageId =
    layout.activePageId === pageId ? (pages[Math.min(index, pages.length - 1)] as Page).id : layout.activePageId;
  return ok(withLayout(state, (l) => ({ ...l, pages, activePageId })));
}

export function movePage(state: DashboardState, pageId: string, step: -1 | 1): DashboardState {
  return withLayout(state, (l) => ({
    ...l,
    pages: swap(
      l.pages,
      l.pages.findIndex((p) => p.id === pageId),
      step,
    ),
  }));
}

// ---- layouts ----------------------------------------------------------------------------------

export function setActiveLayout(state: DashboardState, layoutId: string): DashboardState {
  return state.layouts.some((l) => l.id === layoutId) ? { ...state, activeLayoutId: layoutId } : state;
}

export function addLayout(state: DashboardState, name: string, newId: IdMaker): Result {
  if (state.layouts.length >= LIMITS.layouts) return fail(`You can keep up to ${LIMITS.layouts} layouts.`);
  const clean = cleanName(name);
  if (!clean) return fail('Give the layout a name.');
  const page: Page = { id: newId('page'), name: 'Page 1', tiles: [] };
  const layout: Layout = { id: newId('layout'), name: clean, pages: [page], activePageId: page.id };
  return ok({ ...state, layouts: [...state.layouts, layout], activeLayoutId: layout.id });
}

/** A copy of a layout with fresh ids, so editing the copy never touches the original. */
export function duplicateLayout(state: DashboardState, layoutId: string, newId: IdMaker): Result {
  const source = state.layouts.find((l) => l.id === layoutId);
  if (!source) return ok(state);
  if (state.layouts.length >= LIMITS.layouts) return fail(`You can keep up to ${LIMITS.layouts} layouts.`);
  const pages = source.pages.map((p) => ({ ...p, id: newId('page'), tiles: p.tiles.map((t) => ({ ...t })) }));
  const activeIndex = source.pages.findIndex((p) => p.id === source.activePageId);
  const copy: Layout = {
    id: newId('layout'),
    name: cleanName(`${source.name} copy`) ?? 'Copy',
    pages,
    activePageId: (pages[Math.max(0, activeIndex)] as Page).id,
  };
  return ok({ ...state, layouts: [...state.layouts, copy], activeLayoutId: copy.id });
}

export function renameLayout(state: DashboardState, layoutId: string, name: string): Result {
  const clean = cleanName(name);
  if (!clean) return fail('Give the layout a name.');
  return ok({ ...state, layouts: state.layouts.map((l) => (l.id === layoutId ? { ...l, name: clean } : l)) });
}

export function removeLayout(state: DashboardState, layoutId: string): Result {
  if (state.layouts.length <= 1) return fail('Keep at least one layout.');
  const index = state.layouts.findIndex((l) => l.id === layoutId);
  if (index === -1) return ok(state);
  const layouts = state.layouts.filter((l) => l.id !== layoutId);
  const activeLayoutId =
    state.activeLayoutId === layoutId ? (layouts[Math.min(index, layouts.length - 1)] as Layout).id : state.activeLayoutId;
  return ok({ ...state, layouts, activeLayoutId });
}

// ---- repair -----------------------------------------------------------------------------------

/**
 * Makes saved data safe to use: unique ids, no duplicate sensors on a page, valid ranges, within the
 * limits, and an active layout and page that exist. Sensor ids this version does not know are kept,
 * so a layout is not damaged by opening an older build; the cockpit just skips them.
 */
export function repair(input: DashboardState, newId: IdMaker): DashboardState {
  const usedIds = new Set<string>();
  const unique = (id: string, prefix: string) => {
    let next = id;
    while (usedIds.has(next)) next = newId(prefix);
    usedIds.add(next);
    return next;
  };

  const layouts: Layout[] = input.layouts.slice(0, LIMITS.layouts).map((layout) => {
    const pages: Page[] = layout.pages.slice(0, LIMITS.pages).map((page) => {
      const seen = new Set<string>();
      const tiles = page.tiles
        .filter((t) => (seen.has(t.sensorId) ? false : (seen.add(t.sensorId), true)))
        .slice(0, LIMITS.tilesPerPage)
        .map((t) => ({ ...t, range: t.range && validRange(t.range) ? t.range : null }));
      return { id: unique(page.id, 'page'), name: cleanName(page.name) ?? 'Page', tiles };
    });
    const safePages = pages.length > 0 ? pages : [{ id: unique(newId('page'), 'page'), name: 'Page 1', tiles: [] }];
    const activePageId = safePages.some((p) => p.id === layout.activePageId)
      ? layout.activePageId
      : (safePages[0] as Page).id;
    return { id: unique(layout.id, 'layout'), name: cleanName(layout.name) ?? 'Layout', pages: safePages, activePageId };
  });

  if (layouts.length === 0) return initialState(newId);
  const activeLayoutId = layouts.some((l) => l.id === input.activeLayoutId) ? input.activeLayoutId : (layouts[0] as Layout).id;
  return { version: 1, layouts, activeLayoutId };
}
