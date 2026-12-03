import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Layout, Layouts } from 'react-grid-layout';
import {
  BREAKPOINT_KEYS,
  COLS_BY_BP,
  PANEL_IDS,
  applyView as applyViewTo,
  defaultViewState,
  layoutFor,
  migrateStoredLayouts,
  openDetail as openDetailIn,
  parseViewState,
  resetView as resetViewIn,
  saveGeometry,
  togglePanel as togglePanelIn,
  type BreakpointKey,
  type PanelId,
  type ViewId,
  type ViewState,
} from '../lib/viewModel';

export type { BreakpointKey, PanelId, ViewId } from '../lib/viewModel';
export { COLS_BY_BP, PANEL_MIN_H } from '../lib/viewModel';

/** lo-41lp: one key for the whole view model (views + mix + what's on screen). */
const STORAGE_KEY = 'loupe-views-v1';
/** Pre-lo-41lp keys, read once to migrate (then left alone). */
const LEGACY_LAYOUT_KEY = 'loupe-panel-layout-v3';
const LEGACY_VISIBILITY_KEY = 'loupe-panel-visibility-v1';
const ROW_HEIGHT = 32;

export const BREAKPOINTS = { xl: 1920, lg: 1200, md: 996, sm: 0 } as const;

export function getBreakpointForWidth(width: number): BreakpointKey {
  if (width >= BREAKPOINTS.xl) return 'xl';
  if (width >= BREAKPOINTS.lg) return 'lg';
  if (width >= BREAKPOINTS.md) return 'md';
  return 'sm';
}

function readJson(key: string): unknown {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as unknown) : undefined;
  } catch {
    return undefined;
  }
}

function loadState(): ViewState {
  const saved = parseViewState(readJson(STORAGE_KEY));
  if (saved) return saved;
  const legacyLayout = readJson(LEGACY_LAYOUT_KEY);
  const legacyVisibility = readJson(LEGACY_VISIBILITY_KEY);
  if (legacyLayout !== undefined || legacyVisibility !== undefined) {
    return migrateStoredLayouts(legacyLayout, legacyVisibility);
  }
  return defaultViewState();
}

function persist(state: ViewState): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    /* storage full / blocked — the layout still works for this session */
  }
}

/**
 * The panel grid's state, on top of the pure view model (lo-41lp): six panels,
 * five views that are saved layouts of them, temporary mixes, per-view geometry.
 */
export function usePanelLayout() {
  const [state, setState] = useState<ViewState>(loadState);
  /** Last lit view — what "Reset this view" acts on while in a mix. */
  const lastViewRef = useRef<ViewId>(state.current.view ?? 'capture');
  if (state.current.view) lastViewRef.current = state.current.view;

  const [gridBreakpoint, setGridBreakpoint] = useState<BreakpointKey>(() =>
    getBreakpointForWidth(typeof window !== 'undefined' ? window.innerWidth : 1200),
  );

  useEffect(() => {
    const onResize = () => setGridBreakpoint(getBreakpointForWidth(window.innerWidth));
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useEffect(() => {
    persist(state);
  }, [state]);

  const layouts = useMemo<Layouts>(() => {
    const out: Layouts = {};
    for (const bp of BREAKPOINT_KEYS) out[bp] = layoutFor(state, bp);
    return out;
  }, [state]);

  const visible = useMemo(() => {
    const out = {} as Record<PanelId, boolean>;
    for (const id of PANEL_IDS) out[id] = state.current.visible.includes(id);
    return out;
  }, [state]);

  const saveFromGrid = useCallback(
    (layout: Layout[]) => setState((prev) => saveGeometry(prev, gridBreakpoint, layout)),
    [gridBreakpoint],
  );

  const applyView = useCallback((view: ViewId) => setState((prev) => applyViewTo(prev, view)), []);

  const togglePanelVisibility = useCallback(
    (id: PanelId) => setState((prev) => togglePanelIn(prev, id)),
    [],
  );

  const openDetail = useCallback(() => setState((prev) => openDetailIn(prev)), []);

  /** "Reset this view": default geometry + panel set of the lit (or last lit) view. */
  const resetLayout = useCallback(() => {
    const view = lastViewRef.current;
    setState((prev) => applyViewTo(resetViewIn(prev, view), view));
  }, []);

  return {
    layouts,
    visible,
    currentView: state.current.view,
    cols: COLS_BY_BP,
    rowHeight: ROW_HEIGHT,
    gridBreakpoint,
    onDragStop: saveFromGrid,
    onResizeStop: saveFromGrid,
    applyView,
    togglePanelVisibility,
    openDetail,
    resetLayout,
  };
}

export function useShellWidth(): number {
  const [width, setWidth] = useState(typeof window !== 'undefined' ? window.innerWidth : 1600);

  useEffect(() => {
    const onResize = () => setWidth(window.innerWidth);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  return width;
}
