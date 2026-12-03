import type { Layout } from 'react-grid-layout';

/**
 * lo-41lp — the header model: ONE set of panels, and VIEWS that are saved
 * layouts of them. Pure (no React, no storage access) so every rule here is
 * unit-tested; usePanelLayout wires it to React and localStorage.
 *
 * Shawn's decisions (bead lo-41lp, 2026-10-08):
 *  - size/position tweaks auto-save to the current view; "Reset this view"
 *    restores its default geometry;
 *  - a VIEW is lit only while the visible panels match it; toggling a panel
 *    makes a temporary mix (no view lit) and picking the view again restores
 *    its saved set;
 *  - in Table / Kanban / Mission, clicking a bead opens Detail in place and the
 *    view stays lit ("Detail on demand").
 */

export type PanelId = 'beadList' | 'beadDetail' | 'canvas' | 'table' | 'kanban' | 'mission';

export const PANEL_IDS: readonly PanelId[] = [
  'beadList',
  'beadDetail',
  'canvas',
  'table',
  'kanban',
  'mission',
];

export type ViewId = 'capture' | 'focus' | 'table' | 'kanban' | 'mission';

export const VIEW_IDS: readonly ViewId[] = ['capture', 'focus', 'table', 'kanban', 'mission'];

export type BreakpointKey = 'xl' | 'lg' | 'md' | 'sm';

export const BREAKPOINT_KEYS: readonly BreakpointKey[] = ['xl', 'lg', 'md', 'sm'];

/** More columns on wider screens → finer min-width control on ultrawide. */
export const COLS_BY_BP: Record<BreakpointKey, number> = { xl: 32, lg: 24, md: 20, sm: 16 };

/** Minimum grid rows so panel chrome + primary controls stay visible. */
export const PANEL_MIN_H: Record<PanelId, number> = {
  beadList: 6,
  beadDetail: 7,
  canvas: 8,
  table: 6,
  kanban: 6,
  mission: 6,
};

export type BreakpointLayouts = Record<BreakpointKey, Layout[]>;

export interface ViewDef {
  /** Panels the view shows when picked. */
  panels: readonly PanelId[];
  /** Clicking a bead may add Detail without un-lighting the view. */
  detailOnDemand: boolean;
}

export const VIEW_DEFS: Record<ViewId, ViewDef> = {
  capture: { panels: ['beadList', 'beadDetail', 'canvas'], detailOnDemand: false },
  focus: { panels: ['canvas'], detailOnDemand: false },
  table: { panels: ['table', 'beadDetail'], detailOnDemand: true },
  kanban: { panels: ['kanban', 'beadDetail'], detailOnDemand: true },
  mission: { panels: ['mission'], detailOnDemand: true },
};

const VIEW_H = 14;

function item(i: PanelId, x: number, y: number, w: number, h: number): Layout {
  return { i, x, y, w, h, minW: 3, minH: PANEL_MIN_H[i] };
}

/**
 * Capture's List · Detail · Canvas widths. Each row sums to the breakpoint's
 * column count so the default fills the window (lo-ti8j — it used to stop at
 * 20 of 32 / 16 of 24 / 13 of 20 columns, leaving the right third empty).
 * Canvas keeps the largest share. Saved layouts are not migrated; Reset view
 * picks these up.
 */
const CAPTURE_W: Record<BreakpointKey, [number, number, number]> = {
  xl: [10, 10, 12],
  lg: [7, 7, 10],
  md: [6, 6, 8],
  sm: [8, 8, 16],
};

function defaultLayoutsFor(view: ViewId): BreakpointLayouts {
  const out = {} as BreakpointLayouts;
  for (const bp of BREAKPOINT_KEYS) {
    const cols = COLS_BY_BP[bp];
    const side = Math.max(4, Math.round(cols / 3));
    switch (view) {
      case 'capture': {
        const [lw, dw, cw] = CAPTURE_W[bp];
        out[bp] =
          bp === 'sm'
            ? [
                item('beadList', 0, 0, lw, 7),
                item('beadDetail', lw, 0, dw, 7),
                item('canvas', 0, 7, cw, 8),
              ]
            : [
                item('beadList', 0, 0, lw, VIEW_H),
                item('beadDetail', lw, 0, dw, VIEW_H),
                item('canvas', lw + dw, 0, cw, VIEW_H),
              ];
        break;
      }
      case 'focus':
        out[bp] = [item('canvas', 0, 0, cols, VIEW_H + 4)];
        break;
      case 'table':
      case 'kanban':
        out[bp] = [
          item(view, 0, 0, cols - side, VIEW_H + 4),
          item('beadDetail', cols - side, 0, side, VIEW_H + 4),
        ];
        break;
      case 'mission':
        // Mission is full width; Detail opens on demand as a panel over its right side.
        out[bp] = [
          item('mission', 0, 0, cols, VIEW_H + 4),
          item('beadDetail', cols - side, 0, side, VIEW_H + 4),
        ];
        break;
    }
  }
  return out;
}

export function defaultViewLayouts(view: ViewId): BreakpointLayouts {
  return defaultLayoutsFor(view);
}

export interface ViewState {
  /** Saved geometry per view (decision 1: tweaks auto-save here). */
  views: Record<ViewId, BreakpointLayouts>;
  /** Geometry for panels shown in a temporary mix — never overwrites a view. */
  mix: BreakpointLayouts;
  /** What is on screen: the lit view (null during a mix) and the visible panels. */
  current: { view: ViewId | null; visible: PanelId[] };
}

function emptyLayouts(): BreakpointLayouts {
  return { xl: [], lg: [], md: [], sm: [] };
}

export function defaultViewState(): ViewState {
  const views = {} as Record<ViewId, BreakpointLayouts>;
  for (const v of VIEW_IDS) views[v] = defaultLayoutsFor(v);
  return {
    views,
    mix: emptyLayouts(),
    current: { view: 'capture', visible: [...VIEW_DEFS.capture.panels] },
  };
}

function sameSet(a: readonly PanelId[], b: readonly PanelId[]): boolean {
  const sa = new Set(a);
  const sb = new Set(b);
  return sa.size === sb.size && [...sa].every((x) => sb.has(x));
}

/**
 * Which view is lit for a visible set: an exact match, or (Detail-on-demand
 * views) their set plus Detail. Anything else is a temporary mix → null.
 */
export function activeViewFor(visible: readonly PanelId[]): ViewId | null {
  for (const v of VIEW_IDS) {
    const def = VIEW_DEFS[v];
    if (sameSet(visible, def.panels)) return v;
    if (def.detailOnDemand && sameSet(visible, [...def.panels, 'beadDetail'])) return v;
  }
  return null;
}

function intersects(a: Layout, b: Layout): boolean {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}

/**
 * Where a newly shown panel goes: the first spot (row by row, left to right)
 * where it overlaps nothing; if nothing fits beside, below everything. Panels
 * stay free-floating (the grid allows overlap for drag + bring-to-front) — this
 * only stops a panel from OPENING on top of another (lo-e7qx).
 */
export function placeInFreeSpace(existing: readonly Layout[], panel: Layout, cols: number): Layout {
  const w = Math.min(panel.w, cols);
  const bottom = existing.reduce((m, l) => Math.max(m, l.y + l.h), 0);
  for (let y = 0; y <= bottom; y++) {
    for (let x = 0; x + w <= cols; x++) {
      const candidate = { ...panel, x, y, w };
      if (!existing.some((l) => intersects(candidate, l))) return candidate;
    }
  }
  return { ...panel, x: 0, y: bottom, w };
}

function panelDefault(id: PanelId, bp: BreakpointKey): Layout {
  for (const v of VIEW_IDS) {
    const found = defaultLayoutsFor(v)[bp].find(
      (l) => l.i === id && v !== 'focus' && v !== 'mission',
    );
    if (found) return { ...found };
  }
  return item(id, 0, 0, Math.round(COLS_BY_BP[bp] / 3), VIEW_H);
}

function bucketHas(view: ViewId | null, id: PanelId): boolean {
  if (!view) return false;
  const def = VIEW_DEFS[view];
  return def.panels.includes(id) || (def.detailOnDemand && id === 'beadDetail');
}

/** The grid layout for what is on screen at one breakpoint. */
export function layoutFor(state: ViewState, bp: BreakpointKey): Layout[] {
  const { view, visible } = state.current;
  const out: Layout[] = [];
  for (const id of PANEL_IDS) {
    if (!visible.includes(id)) continue;
    const src = bucketHas(view, id) ? state.views[view as ViewId][bp] : state.mix[bp];
    const saved = src.find((l) => l.i === id);
    out.push(saved ? { ...saved } : placeInFreeSpace(out, panelDefault(id, bp), COLS_BY_BP[bp]));
  }
  return out;
}

/** Pick a view: show its saved panel set (decision 3 — restores the set after a mix). */
export function applyView(state: ViewState, view: ViewId): ViewState {
  return { ...state, current: { view, visible: [...VIEW_DEFS[view].panels] } };
}

/**
 * Toggle one panel. The result is a temporary mix unless the new visible set
 * happens to match a view exactly. Geometry of what's already on screen is
 * carried into the mix bucket so nothing jumps; a newly shown panel is placed
 * in free space.
 */
export function togglePanel(state: ViewState, id: PanelId): ViewState {
  const wasVisible = state.current.visible.includes(id);
  const visible = wasVisible
    ? state.current.visible.filter((p) => p !== id)
    : PANEL_IDS.filter((p) => p === id || state.current.visible.includes(p));
  const mix = emptyLayouts();
  for (const bp of BREAKPOINT_KEYS) {
    const onScreen = layoutFor(state, bp);
    const kept = onScreen.filter((l) => visible.includes(l.i as PanelId));
    if (!wasVisible) {
      const saved = state.mix[bp].find((l) => l.i === id);
      kept.push(
        saved ? { ...saved } : placeInFreeSpace(kept, panelDefault(id, bp), COLS_BY_BP[bp]),
      );
    }
    mix[bp] = kept;
  }
  const view = activeViewFor(visible);
  return { ...state, mix, current: { view, visible } };
}

/** Clicking a bead: make sure Detail is on screen (Detail on demand keeps the view lit). */
export function openDetail(state: ViewState): ViewState {
  if (state.current.visible.includes('beadDetail')) return state;
  const { view } = state.current;
  if (view && VIEW_DEFS[view].detailOnDemand) {
    return {
      ...state,
      current: {
        view,
        visible: PANEL_IDS.filter((p) => p === 'beadDetail' || state.current.visible.includes(p)),
      },
    };
  }
  return togglePanel(state, 'beadDetail');
}

/** Persist a geometry change from the grid (decision 1: tweaks auto-save). */
export function saveGeometry(
  state: ViewState,
  bp: BreakpointKey,
  layout: readonly Layout[],
): ViewState {
  const { view } = state.current;
  const views = { ...state.views };
  const mix = { ...state.mix };
  for (const l of layout) {
    const id = l.i as PanelId;
    if (view && bucketHas(view, id)) {
      const bucket = { ...views[view] };
      bucket[bp] = [...bucket[bp].filter((x) => x.i !== id), { ...l }];
      views[view] = bucket;
    } else {
      mix[bp] = [...mix[bp].filter((x) => x.i !== id), { ...l }];
    }
  }
  return { ...state, views, mix };
}

/** "Reset this view": that view's default geometry; other views untouched. */
export function resetView(state: ViewState, view: ViewId): ViewState {
  return { ...state, views: { ...state.views, [view]: defaultLayoutsFor(view) } };
}

function isLayoutArray(x: unknown): x is Layout[] {
  return (
    Array.isArray(x) &&
    x.every(
      (l) =>
        l !== null &&
        typeof l === 'object' &&
        typeof (l as Layout).i === 'string' &&
        ['x', 'y', 'w', 'h'].every((k) =>
          Number.isFinite((l as unknown as Record<string, number>)[k]),
        ),
    )
  );
}

function isPanelId(x: unknown): x is PanelId {
  return typeof x === 'string' && (PANEL_IDS as readonly string[]).includes(x);
}

/** Read a persisted ViewState defensively; anything malformed → null. */
export function parseViewState(raw: unknown): ViewState | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Partial<ViewState>;
  const base = defaultViewState();
  if (!r.views || !r.current || !Array.isArray(r.current.visible)) return null;
  for (const v of VIEW_IDS) {
    const src = (r.views as Partial<Record<ViewId, Partial<BreakpointLayouts>>>)[v];
    if (!src) continue;
    for (const bp of BREAKPOINT_KEYS)
      if (isLayoutArray(src[bp])) base.views[v][bp] = src[bp] as Layout[];
  }
  if (r.mix)
    for (const bp of BREAKPOINT_KEYS) if (isLayoutArray(r.mix[bp])) base.mix[bp] = r.mix[bp];
  const visible = r.current.visible.filter(isPanelId);
  base.current = { view: activeViewFor(visible), visible };
  return base;
}

/**
 * One-time migration from the pre-lo-41lp keys (loupe-panel-layout-v3 +
 * loupe-panel-visibility-v1): List / Detail / Canvas geometry becomes the
 * Capture view's; the old shared 'view' slot is dropped (Table / Kanban /
 * Mission start from their defaults). Never yields an empty screen.
 */
export function migrateStoredLayouts(rawLayout: unknown, rawVisibility: unknown): ViewState {
  const state = defaultViewState();
  if (rawLayout && typeof rawLayout === 'object') {
    const old = rawLayout as Partial<Record<BreakpointKey, unknown>>;
    for (const bp of BREAKPOINT_KEYS) {
      const items = old[bp];
      if (!isLayoutArray(items)) continue;
      const capture = items.filter(
        (l) => l.i === 'beadList' || l.i === 'beadDetail' || l.i === 'canvas',
      );
      if (capture.length === 3) state.views.capture[bp] = capture.map((l) => ({ ...l }));
    }
  }
  if (rawVisibility && typeof rawVisibility === 'object') {
    const vis = rawVisibility as Partial<Record<string, unknown>>;
    const shown = (['beadList', 'beadDetail', 'canvas'] as PanelId[]).filter(
      (p) => vis[p] !== false,
    );
    if (shown.length > 0 && shown.length < 3) {
      state.current = { view: activeViewFor(shown), visible: shown };
    }
  }
  return state;
}

/** Canonical URL per view. /list (not /table) keeps existing links and specs working. */
export const VIEW_PATHS: Record<ViewId, string> = {
  capture: '/',
  focus: '/focus',
  table: '/list',
  kanban: '/kanban',
  mission: '/mission',
};

/** Which view a URL opens; old URLs stay as aliases (/table, /view/mission). Unknown → null. */
export function viewForPath(path: string): ViewId | null {
  switch (path) {
    case '/':
      return 'capture';
    case '/focus':
      return 'focus';
    case '/list':
    case '/table':
      return 'table';
    case '/kanban':
      return 'kanban';
    case '/mission':
    case '/view/mission':
      return 'mission';
    default:
      return null;
  }
}
