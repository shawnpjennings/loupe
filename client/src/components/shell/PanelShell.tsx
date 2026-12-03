import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import GridLayout from 'react-grid-layout';
import type { Layout, Layouts } from 'react-grid-layout';
import type { MouseEvent, ReactNode } from 'react';
import { type BreakpointKey, type PanelId } from '../../hooks/usePanelLayout';
import { GRID_MARGIN, GRID_PAD_Y, fitRowHeight } from '../../lib/gridFit';
import 'react-grid-layout/css/styles.css';

interface PanelShellProps {
  layouts: Layouts;
  cols: Record<BreakpointKey, number>;
  rowHeight: number;
  visible: Record<PanelId, boolean>;
  gridBreakpoint: BreakpointKey;
  /** Geometry tweaks auto-save to the current view (lo-41lp). */
  onDragStop: (layout: Layout[]) => void;
  onResizeStop: (layout: Layout[]) => void;
  /** Shown in the grid area when every panel is hidden (lo-qzht). */
  emptyState?: ReactNode;
  children: Record<PanelId, ReactNode>;
}

const PANEL_ORDER: PanelId[] = ['beadList', 'beadDetail', 'canvas', 'table', 'kanban', 'mission'];

const DEFAULT_PANEL_Z: Record<PanelId, number> = {
  beadList: 1,
  table: 2,
  kanban: 2,
  mission: 2,
  canvas: 3,
  // Detail opens on demand over Mission's right side (lo-41lp) — keep it above.
  beadDetail: 4,
};

/**
 * Focused panels occupy a tight band starting here. bringPanelToFront re-ranks
 * within [PANEL_FOCUS_Z_BASE, PANEL_FOCUS_Z_BASE + #panels) rather than letting a
 * counter climb unbounded — so overlays only need to clear a fixed ceiling.
 * See the z-index scale in index.css; all portaled/fixed overlays sit at 1000+.
 * (lo-5rwo)
 */
const PANEL_FOCUS_Z_BASE = 100;

/**
 * Panels kept mounted while hidden (lo-41lp). Detail holds an unsaved bead form
 * and Canvas holds the live Konva stage that Create flattens — unmounting either
 * on a view switch would lose work (the old full-width Mission view kept the grid
 * mounted for this reason, lo-iuab). Their content renders through a portal into
 * a persistent host element that is moved between its grid slot and a hidden
 * parking spot, so React never remounts it. Other panels unmount normally.
 */
const KEEP_ALIVE: readonly PanelId[] = ['beadDetail', 'canvas'];

/** All four edges + bottom corners (top corners stay the drag-header zone, lo-u8q2).
 *  The top edge ('n') is a thin strip layered above the drag header so the first
 *  ~8px resize and the rest of the header drags. (lo-zfti) */
const RESIZE_HANDLES = ['n', 's', 'w', 'e', 'se', 'sw'] as const;

const DRAG_CANCEL =
  '.shell-panel-body, .shell-panel-body *, input:not([type="range"]), textarea, button, select, a, [role="button"]';
const DRAG_HANDLE = '.panel-drag-handle, .drag-handle';
/** Grid-slot element that stands in for a keep-alive panel's header (lo-70qe). */
const KEEP_ALIVE_PROXY = 'keepalive-drag-proxy';

export function PanelShell({
  layouts,
  cols,
  rowHeight,
  visible,
  gridBreakpoint,
  onDragStop,
  onResizeStop,
  emptyState,
  children,
}: PanelShellProps) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const [panelZ, setPanelZ] = useState<Partial<Record<PanelId, number>>>({});

  const applyPanelZIndex = useCallback((id: PanelId, z: number) => {
    const slot = scrollRef.current?.querySelector(`[data-panel-id="${id}"]`);
    const gridItem = slot?.closest('.react-grid-item') as HTMLElement | null;
    if (gridItem) gridItem.style.zIndex = String(z);
  }, []);

  const bringPanelToFront = useCallback(
    (id: PanelId) => {
      // Re-rank instead of incrementing a counter: the focused panel goes on top,
      // the rest keep their relative order, all rebased into a bounded band. This
      // keeps panel z-index from climbing unbounded past the overlay floor. (lo-5rwo)
      setPanelZ((prev) => {
        const others = (Object.entries(prev) as [PanelId, number][])
          .filter(([pid]) => pid !== id)
          .sort((a, b) => a[1] - b[1]);
        const next: Partial<Record<PanelId, number>> = {};
        let z = PANEL_FOCUS_Z_BASE;
        for (const [pid] of others) {
          next[pid] = z;
          applyPanelZIndex(pid, z);
          z += 1;
        }
        next[id] = z;
        applyPanelZIndex(id, z);
        return next;
      });
    },
    [applyPanelZIndex],
  );

  const handlePanelPointerDown = useCallback(
    (id: PanelId, event: MouseEvent<HTMLDivElement>) => {
      if ((event.target as HTMLElement).closest('.react-resizable-handle')) return;
      bringPanelToFront(id);
    },
    [bringPanelToFront],
  );

  const [containerWidth, setContainerWidth] = useState(
    typeof window !== 'undefined' ? window.innerWidth : 1200,
  );
  /** Height the grid may use: the scroll area's content box (lo-dhrb). 0 = not measured yet. */
  const [containerHeight, setContainerHeight] = useState(0);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => {
      // Hidden (e.g. behind the full-width Mission view, lo-iuab) measures 0 —
      // keep the last real size so the grid doesn't lay out at zero.
      if (entry.contentRect.width > 0) setContainerWidth(entry.contentRect.width);
      if (entry.contentRect.height > 0) setContainerHeight(entry.contentRect.height);
    });
    ro.observe(el);
    setContainerWidth(el.clientWidth);
    return () => ro.disconnect();
  }, []);

  const colCount = cols[gridBreakpoint];
  const layout = layouts[gridBreakpoint] ?? [];

  const activePanels = PANEL_ORDER.filter((id) => visible[id]);

  // The layout handed to react-grid-layout must contain an entry for EVERY
  // rendered child and NOTHING ELSE. An orphan entry (a panel in the layout but
  // not rendered — e.g. a panel hidden in the current view)
  // makes RGL auto-place that panel at its minW (x:0) the moment it mounts,
  // then persist the shrunken geometry — the panel reopens tiny (lo-1daq).
  const activeSet = new Set(activePanels);
  const visibleLayout = layout.filter((l) => activeSet.has(l.i as PanelId));
  const gridRows = visibleLayout.reduce((max, l) => Math.max(max, l.y + l.h), 0);
  const fittedRowHeight = fitRowHeight(rowHeight, gridRows, containerHeight);

  useEffect(() => {
    for (const id of activePanels) {
      applyPanelZIndex(id, panelZ[id] ?? DEFAULT_PANEL_Z[id]);
    }
  }, [activePanels, layout, panelZ, applyPanelZIndex]);

  // Keep-alive hosts: one persistent element per KEEP_ALIVE panel.
  const hostsRef = useRef<Partial<Record<PanelId, HTMLDivElement>>>({});
  const bringToFrontRef = useRef(bringPanelToFront);
  bringToFrontRef.current = bringPanelToFront;
  // React routes a portal's events along its React parent (this shell), not the
  // grid item it sits in, so neither RGL's DraggableCore nor the slot's
  // onMouseDownCapture ever saw a press inside Detail or Canvas (lo-70qe).
  // Listen natively on the host: bring the panel forward, and re-send header
  // presses to the slot's proxy element, which RGL accepts as a drag handle.
  const relayKeepAlivePress = (id: PanelId, e: globalThis.MouseEvent) => {
    bringToFrontRef.current(id);
    const target = e.target as Element;
    if (!target.closest(DRAG_HANDLE) || target.closest(DRAG_CANCEL)) return;
    const proxy = hostsRef.current[id]?.parentElement;
    if (!proxy?.classList.contains(KEEP_ALIVE_PROXY)) return;
    proxy.dispatchEvent(
      new MouseEvent('mousedown', {
        bubbles: true,
        cancelable: true,
        view: window,
        clientX: e.clientX,
        clientY: e.clientY,
        screenX: e.screenX,
        screenY: e.screenY,
        button: e.button,
        buttons: e.buttons,
        ctrlKey: e.ctrlKey,
        shiftKey: e.shiftKey,
        altKey: e.altKey,
        metaKey: e.metaKey,
      }),
    );
  };
  const hostFor = (id: PanelId): HTMLDivElement => {
    let host = hostsRef.current[id];
    if (!host) {
      host = document.createElement('div');
      host.className = 'panel-keepalive-host h-full min-h-0';
      host.addEventListener('mousedown', (e) => relayKeepAlivePress(id, e));
      hostsRef.current[id] = host;
    }
    return host;
  };
  const parkingRef = useRef<HTMLDivElement>(null);
  // A hidden keep-alive panel's slot is gone — park its host so it stays in the document.
  useLayoutEffect(() => {
    for (const id of KEEP_ALIVE) {
      if (!visible[id] && parkingRef.current) parkingRef.current.appendChild(hostFor(id));
    }
  });

  return (
    <div
      ref={scrollRef}
      className="panel-shell-scroll flex-1 min-h-0 w-full px-3 pb-2 overflow-auto"
      data-testid="panel-shell"
    >
      {activePanels.length === 0 && emptyState}
      <GridLayout
        className="panel-grid"
        width={containerWidth}
        layout={visibleLayout}
        cols={colCount}
        rowHeight={fittedRowHeight}
        onDragStop={onDragStop}
        onResizeStop={onResizeStop}
        draggableHandle={`${DRAG_HANDLE}, .${KEEP_ALIVE_PROXY}`}
        draggableCancel={DRAG_CANCEL}
        margin={[GRID_MARGIN, GRID_MARGIN] as [number, number]}
        containerPadding={[0, GRID_PAD_Y] as [number, number]}
        allowOverlap
        compactType={null}
        resizeHandles={[...RESIZE_HANDLES]}
      >
        {activePanels.map((id) => (
          <div
            key={id}
            data-panel-id={id}
            onMouseDownCapture={(e) => handlePanelPointerDown(id, e)}
            className={`grid-panel-slot min-h-0 h-full ${id === 'beadDetail' ? 'bead-detail-grid-item' : ''}`}
          >
            {KEEP_ALIVE.includes(id) ? (
              <div
                className={`${KEEP_ALIVE_PROXY} h-full min-h-0`}
                ref={(el) => {
                  const host = hostFor(id);
                  if (el && host.parentElement !== el) el.appendChild(host);
                }}
              />
            ) : (
              children[id]
            )}
          </div>
        ))}
      </GridLayout>
      <div ref={parkingRef} hidden data-testid="panel-parking" />
      {KEEP_ALIVE.map((id) => createPortal(children[id], hostFor(id), id))}
    </div>
  );
}
