import { describe, it, expect } from 'vitest';
import type { Layout } from 'react-grid-layout';
import {
  PANEL_IDS,
  VIEW_DEFS,
  VIEW_IDS,
  COLS_BY_BP,
  BREAKPOINT_KEYS,
  activeViewFor,
  applyView,
  defaultViewLayouts,
  defaultViewState,
  layoutFor,
  migrateStoredLayouts,
  openDetail,
  parseViewState,
  placeInFreeSpace,
  resetView,
  saveGeometry,
  togglePanel,
  viewForPath,
  VIEW_PATHS,
  type PanelId,
} from './viewModel';
import { FILL_ROWS } from './gridFit';

function intersects(a: Layout, b: Layout): boolean {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}

function noOverlap(layout: Layout[]): boolean {
  return layout.every((a, i) => layout.every((b, j) => i === j || !intersects(a, b)));
}

describe('panels and views (lo-41lp)', () => {
  it('has exactly six panels', () => {
    expect([...PANEL_IDS].sort()).toEqual(
      ['beadDetail', 'beadList', 'canvas', 'kanban', 'mission', 'table'].sort(),
    );
  });

  it('defines exactly five views with their panel sets', () => {
    expect([...VIEW_IDS]).toEqual(['capture', 'focus', 'table', 'kanban', 'mission']);
    expect([...VIEW_DEFS.capture.panels]).toEqual(['beadList', 'beadDetail', 'canvas']);
    expect([...VIEW_DEFS.focus.panels]).toEqual(['canvas']);
    expect([...VIEW_DEFS.table.panels]).toEqual(['table', 'beadDetail']);
    expect([...VIEW_DEFS.kanban.panels]).toEqual(['kanban', 'beadDetail']);
    expect([...VIEW_DEFS.mission.panels]).toEqual(['mission']);
  });

  it('every default view layout stays inside its grid at every breakpoint', () => {
    for (const v of VIEW_IDS) {
      for (const bp of BREAKPOINT_KEYS) {
        for (const l of defaultViewLayouts(v)[bp]) {
          expect(l.x + l.w).toBeLessThanOrEqual(COLS_BY_BP[bp]);
        }
      }
    }
  });

  it('every default view spans the full width and at least FILL_ROWS rows (lo-ti8j)', () => {
    for (const v of VIEW_IDS) {
      for (const bp of BREAKPOINT_KEYS) {
        const layout = defaultViewLayouts(v)[bp];
        expect(Math.min(...layout.map((l) => l.x))).toBe(0);
        expect(Math.max(...layout.map((l) => l.x + l.w))).toBe(COLS_BY_BP[bp]);
        expect(Math.max(...layout.map((l) => l.y + l.h))).toBeGreaterThanOrEqual(FILL_ROWS);
      }
    }
  });
});

describe('activeViewFor — which view is lit', () => {
  const cases: [PanelId[], string | null][] = [
    [['beadList', 'beadDetail', 'canvas'], 'capture'],
    [['canvas', 'beadList', 'beadDetail'], 'capture'],
    [['canvas'], 'focus'],
    [['table', 'beadDetail'], 'table'],
    [['kanban', 'beadDetail'], 'kanban'],
    [['mission'], 'mission'],
    [['mission', 'beadDetail'], 'mission'],
    // Detail switched off by hand is a temporary mix (decision 3)
    [['kanban'], null],
    [['kanban', 'beadDetail', 'beadList'], null],
    [['beadList', 'beadDetail'], null],
    [[], null],
    [['table', 'kanban'], null],
  ];
  for (const [visible, expected] of cases) {
    it(`${JSON.stringify(visible)} → ${expected}`, () => {
      expect(activeViewFor(visible)).toBe(expected);
    });
  }
});

describe('placeInFreeSpace — a newly shown panel never opens on another (lo-e7qx)', () => {
  const panel: Layout = { i: 'table', x: 0, y: 0, w: 8, h: 6 };

  it('an empty grid places at the origin', () => {
    expect(placeInFreeSpace([], panel, 32)).toMatchObject({ x: 0, y: 0 });
  });

  it('a partially filled grid places beside without intersecting', () => {
    const existing: Layout[] = [{ i: 'a', x: 0, y: 0, w: 10, h: 6 }];
    const placed = placeInFreeSpace(existing, panel, 32);
    expect(existing.some((l) => intersects(l, placed))).toBe(false);
    expect(placed.y).toBe(0);
  });

  it('a full-width row places below', () => {
    const existing: Layout[] = [{ i: 'a', x: 0, y: 0, w: 32, h: 6 }];
    expect(placeInFreeSpace(existing, panel, 32)).toMatchObject({ x: 0, y: 6 });
  });

  it('never intersects across 20 random layouts', () => {
    let seed = 7;
    const rnd = (n: number) => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return seed % n;
    };
    for (let run = 0; run < 20; run++) {
      const existing: Layout[] = [];
      for (let k = 0; k < 4; k++) {
        existing.push(
          placeInFreeSpace(existing, { i: `p${k}`, x: 0, y: 0, w: 3 + rnd(12), h: 4 + rnd(8) }, 32),
        );
      }
      const placed = placeInFreeSpace(existing, { ...panel, w: 3 + rnd(20) }, 32);
      expect(existing.some((l) => intersects(l, placed))).toBe(false);
      expect(placed.x + placed.w).toBeLessThanOrEqual(32);
    }
  });
});

describe('view state: views, mixes, Detail on demand, reset', () => {
  it('starts on Capture with List + Detail + Canvas, no overlap', () => {
    const s = defaultViewState();
    expect(s.current).toEqual({ view: 'capture', visible: ['beadList', 'beadDetail', 'canvas'] });
    for (const bp of BREAKPOINT_KEYS) expect(noOverlap(layoutFor(s, bp))).toBe(true);
  });

  it('toggling a panel in a view makes a temporary mix; picking the view restores its set', () => {
    let s = applyView(defaultViewState(), 'kanban');
    expect(s.current.view).toBe('kanban');
    s = togglePanel(s, 'beadList');
    expect(s.current.view).toBeNull();
    expect(s.current.visible).toEqual(['beadList', 'beadDetail', 'kanban']);
    s = applyView(s, 'kanban');
    expect(s.current).toEqual({ view: 'kanban', visible: ['kanban', 'beadDetail'] });
  });

  it('a panel shown into a mix opens in free space', () => {
    let s = defaultViewState();
    for (const id of ['table', 'kanban', 'mission'] as PanelId[]) {
      s = togglePanel(s, id);
      for (const bp of BREAKPOINT_KEYS) expect(noOverlap(layoutFor(s, bp))).toBe(true);
    }
  });

  it('clicking a bead in Mission opens Detail and keeps Mission lit', () => {
    const s = openDetail(applyView(defaultViewState(), 'mission'));
    expect(s.current).toEqual({ view: 'mission', visible: ['beadDetail', 'mission'] });
  });

  it('clicking a bead in Focus opens Detail as a mix', () => {
    const s = openDetail(applyView(defaultViewState(), 'focus'));
    expect(s.current.view).toBeNull();
    expect(s.current.visible).toContain('beadDetail');
  });

  it('geometry tweaks save to the current view; a mix never overwrites a view', () => {
    let s = applyView(defaultViewState(), 'kanban');
    const moved = { ...layoutFor(s, 'xl').find((l) => l.i === 'kanban')!, w: 12 };
    s = saveGeometry(s, 'xl', [moved]);
    expect(s.views.kanban.xl.find((l) => l.i === 'kanban')!.w).toBe(12);
    s = togglePanel(s, 'beadList');
    const mixMove = { ...layoutFor(s, 'xl').find((l) => l.i === 'kanban')!, w: 20 };
    s = saveGeometry(s, 'xl', [mixMove]);
    expect(s.views.kanban.xl.find((l) => l.i === 'kanban')!.w).toBe(12);
    s = applyView(s, 'kanban');
    expect(layoutFor(s, 'xl').find((l) => l.i === 'kanban')!.w).toBe(12);
  });

  it('resetView restores only that view', () => {
    let s = applyView(defaultViewState(), 'capture');
    s = saveGeometry(s, 'xl', [{ ...s.views.capture.xl[0], w: 9 }]);
    s = applyView(s, 'kanban');
    s = saveGeometry(s, 'xl', [{ ...s.views.kanban.xl[0], w: 11 }]);
    s = resetView(s, 'kanban');
    expect(s.views.kanban).toEqual(defaultViewLayouts('kanban'));
    expect(s.views.capture.xl.find((l) => l.i === 'beadList')!.w).toBe(9);
  });

  it('hiding every panel is allowed (the empty state handles it)', () => {
    let s = applyView(defaultViewState(), 'focus');
    s = togglePanel(s, 'canvas');
    expect(s.current).toEqual({ view: null, visible: [] });
    expect(layoutFor(s, 'xl')).toEqual([]);
  });
});

describe('persistence', () => {
  it('parseViewState round-trips a saved state', () => {
    let s = togglePanel(applyView(defaultViewState(), 'table'), 'canvas');
    s = saveGeometry(s, 'lg', [{ ...layoutFor(s, 'lg')[0], h: 9 }]);
    expect(parseViewState(JSON.parse(JSON.stringify(s)))).toEqual(s);
  });

  it('parseViewState rejects malformed input', () => {
    expect(parseViewState(null)).toBeNull();
    expect(parseViewState('nope')).toBeNull();
    expect(parseViewState({ views: {} })).toBeNull();
  });

  it('migrates old Capture geometry and keeps a visible screen', () => {
    const oldLayout = {
      xl: [
        { i: 'beadList', x: 0, y: 0, w: 7, h: 10 },
        { i: 'beadDetail', x: 7, y: 0, w: 7, h: 10 },
        { i: 'canvas', x: 14, y: 0, w: 9, h: 10 },
        { i: 'view', x: 0, y: 10, w: 26, h: 10 },
      ],
    };
    const s = migrateStoredLayouts(oldLayout, {
      beadList: true,
      beadDetail: true,
      canvas: true,
      view: true,
    });
    expect(s.current.view).toBe('capture');
    expect(s.views.capture.xl.find((l) => l.i === 'beadList')!.w).toBe(7);
    expect(s.views.capture.lg).toEqual(defaultViewLayouts('capture').lg);
  });

  it('migrates a partial old visibility into a mix', () => {
    const s = migrateStoredLayouts(undefined, { beadList: false, beadDetail: true, canvas: true });
    expect(s.current.visible).toEqual(['beadDetail', 'canvas']);
    expect(s.current.view).toBeNull();
  });

  it('migrates all-hidden or missing visibility to Capture, never empty', () => {
    expect(
      migrateStoredLayouts(undefined, { beadList: false, beadDetail: false, canvas: false }).current
        .visible,
    ).toEqual(['beadList', 'beadDetail', 'canvas']);
    expect(migrateStoredLayouts(undefined, undefined).current.view).toBe('capture');
  });

  it('migrates garbage to defaults', () => {
    expect(migrateStoredLayouts('garbage', 42)).toEqual(defaultViewState());
    expect(migrateStoredLayouts({ xl: [{ i: 'beadList', x: 'a' }] }, [])).toEqual(
      defaultViewState(),
    );
  });
});

describe('routes ↔ views', () => {
  it('maps every URL, including old aliases', () => {
    expect(viewForPath('/')).toBe('capture');
    expect(viewForPath('/focus')).toBe('focus');
    expect(viewForPath('/list')).toBe('table');
    expect(viewForPath('/table')).toBe('table');
    expect(viewForPath('/kanban')).toBe('kanban');
    expect(viewForPath('/mission')).toBe('mission');
    expect(viewForPath('/view/mission')).toBe('mission');
    expect(viewForPath('/nope')).toBeNull();
  });

  it('every view has a canonical path that maps back to it', () => {
    for (const v of VIEW_IDS) expect(viewForPath(VIEW_PATHS[v])).toBe(v);
  });
});
