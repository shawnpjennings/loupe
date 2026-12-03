import type { Page } from '@playwright/test';
import { test, expect } from '../fixtures';
import { useBeadCleanup, createTrackedBead } from '../helpers/bead-cleanup';
import { TEST_WORKSPACE } from '../helpers/test-workspace';

/**
 * lo-41lp — Shawn's header model (2026-10-08): ONE set of panels (List ·
 * Detail · Canvas · Table · Kanban · Mission); VIEWS are saved layouts of them.
 *  - PANELS shows exactly what's on screen; a VIEW is lit only while the
 *    visible panels match it; toggling a panel makes a temporary mix and
 *    picking the view again restores its set.
 *  - size/position tweaks save per view; "Reset this view" restores the default.
 *  - clicking a bead in Kanban / Table / Mission opens Detail in place; a
 *    press-and-move on a Kanban card drags it instead.
 * Geometry tweaks are seeded through the saved state: react-grid-layout's
 * resize can't be driven by synthetic pointer input (see lo-fln.spec.ts).
 * Tests clear storage once up front (not per navigation) so persistence across
 * reloads is observable.
 */
// The suite's own workspace, never the repo's .beads (lo-od5g).
const WORKSPACE_ROOT = TEST_WORKSPACE;
const SERVER_PORT = Number(process.env.PORT || 3002);
const BASE_URL = `http://localhost:${SERVER_PORT}`;

type View = 'capture' | 'focus' | 'table' | 'kanban' | 'mission';

const VIEW_BUTTON: Record<View, string> = {
  capture: 'nav-capture',
  focus: 'focus-toggle',
  table: 'nav-table',
  kanban: 'nav-kanban',
  mission: 'nav-mission',
};

const VIEW_PANELS: Record<View, string[]> = {
  capture: ['beadDetail', 'beadList', 'canvas'],
  focus: ['canvas'],
  table: ['beadDetail', 'table'],
  kanban: ['beadDetail', 'kanban'],
  mission: ['mission'],
};

async function freshApp(page: Page, path = '/'): Promise<void> {
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.goto(path);
  await expect(page.getByTestId('view-nav-group')).toBeVisible({ timeout: 20000 });
}

function visiblePanels(page: Page): Promise<string[]> {
  return page.evaluate(() =>
    [...document.querySelectorAll('[data-panel-id]')]
      .filter((el) => el.getBoundingClientRect().width > 0)
      .map((el) => el.getAttribute('data-panel-id') ?? '')
      .sort(),
  );
}

function litViews(page: Page): Promise<string[]> {
  return page.evaluate(() =>
    [
      ...document.querySelectorAll('[data-testid="view-nav-group"] button[aria-pressed="true"]'),
    ].map((b) => b.getAttribute('data-testid') ?? ''),
  );
}

function panelWidth(page: Page, id: string): Promise<number> {
  return page.evaluate((id) => {
    const el = document.querySelector(`[data-panel-id="${id}"]`)?.closest('.react-grid-item');
    return el ? Math.round(el.getBoundingClientRect().width) : -1;
  }, id);
}

test.describe('Views are saved layouts of panels [lo-41lp]', () => {
  test.use({ viewport: { width: 1600, height: 1000 } });
  const beads = useBeadCleanup(WORKSPACE_ROOT);

  test('(a) every view → every other view: lit VIEW and visible panels match the target', async ({
    page,
  }) => {
    await freshApp(page);
    const views = Object.keys(VIEW_BUTTON) as View[];
    let checked = 0;
    for (const from of views) {
      for (const to of views) {
        if (from === to) continue;
        await page.getByTestId(VIEW_BUTTON[from]).click();
        await page.getByTestId(VIEW_BUTTON[to]).click();
        await expect.poll(() => visiblePanels(page)).toEqual(VIEW_PANELS[to]);
        await expect.poll(() => litViews(page)).toEqual([VIEW_BUTTON[to]]);
        checked++;
      }
    }
    expect(checked).toBe(20);
  });

  test('(b) toggling a panel makes a mix (no VIEW lit); picking the view restores its set', async ({
    page,
  }) => {
    await freshApp(page, '/kanban');
    await page.getByTestId('panel-toggle-beadList').click();
    await expect.poll(() => litViews(page)).toEqual([]);
    await expect.poll(() => visiblePanels(page)).toEqual(['beadDetail', 'beadList', 'kanban']);
    await expect(page.getByTestId('panel-toggle-beadList')).toHaveAttribute('aria-pressed', 'true');

    await page.getByTestId('nav-kanban').click();
    await expect.poll(() => litViews(page)).toEqual(['nav-kanban']);
    await expect.poll(() => visiblePanels(page)).toEqual(['beadDetail', 'kanban']);
  });

  test('(c) a Kanban size tweak is kept across leaving and returning; Reset view restores it', async ({
    page,
  }) => {
    await freshApp(page, '/kanban');
    const defaultWidth = await panelWidth(page, 'kanban');
    // Persist a tweak exactly as a resize would (viewport 1600 → the lg breakpoint).
    await page.evaluate(() => {
      const s = JSON.parse(localStorage.getItem('loupe-views-v1') ?? 'null');
      s.views.kanban.lg = s.views.kanban.lg.map((l: { i: string; w: number }) =>
        l.i === 'kanban' ? { ...l, w: 8 } : l,
      );
      localStorage.setItem('loupe-views-v1', JSON.stringify(s));
    });
    await page.reload();
    await expect.poll(() => panelWidth(page, 'kanban')).toBeLessThan(defaultWidth - 100);
    const tweaked = await panelWidth(page, 'kanban');

    await page.getByTestId('nav-capture').click();
    await page.getByTestId('nav-kanban').click();
    await expect.poll(() => panelWidth(page, 'kanban')).toBe(tweaked);

    await page.getByTestId('reset-layout-btn').click();
    await expect.poll(() => panelWidth(page, 'kanban')).toBe(defaultWidth);
  });

  test('(d) clicking a Kanban card opens it in Detail, in place', async ({ page, request }) => {
    const id = await createTrackedBead(
      request,
      BASE_URL,
      { title: 'lo-41lp click-to-open bead', type: 'task', priority: 3 },
      beads,
    );
    await freshApp(page, '/kanban');
    const card = page.getByTestId(`kanban-card-${id}`);
    await expect(card).toBeVisible({ timeout: 20000 });
    await card.click();
    await expect(page.getByTestId('bead-editor')).toContainText(id, { timeout: 20000 });
    await expect(page).toHaveURL(/\/kanban$/);
    await expect.poll(() => litViews(page)).toEqual(['nav-kanban']);
  });

  test('(e) press-and-move drags a card to another column and does NOT open it', async ({
    page,
    request,
  }) => {
    const id = await createTrackedBead(
      request,
      BASE_URL,
      { title: 'lo-41lp drag bead', type: 'task', priority: 3 },
      beads,
    );
    await freshApp(page, '/kanban');
    const card = page.getByTestId(`kanban-card-${id}`);
    await expect(card).toBeVisible({ timeout: 20000 });
    // A new bead sorts to the bottom of a long OPEN column — bring it on screen first.
    await card.scrollIntoViewIfNeeded();
    // Live updates can reflow the column; only press once the card has stopped moving.
    let from = (await card.boundingBox())!;
    await expect
      .poll(
        async () => {
          const now = (await card.boundingBox())!;
          const settled = Math.abs(now.y - from.y) < 1 && Math.abs(now.x - from.x) < 1;
          from = now;
          return settled;
        },
        { intervals: [300, 300, 300, 500, 500, 1000] },
      )
      .toBe(true);
    const target = (await page.getByTestId('kanban-column-in_progress').boundingBox())!;
    const dropY = Math.max(target.y + 40, Math.min(from.y, target.y + target.height - 40));

    await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
    await page.mouse.down();
    // dnd-kit starts a drag only after 5px of movement — a click never drags.
    await page.mouse.move(from.x + from.width / 2 + 12, from.y + from.height / 2 + 4, { steps: 4 });
    await page.mouse.move(target.x + target.width / 2, dropY, { steps: 12 });
    await page.mouse.up();

    await expect
      .poll(async () => (await (await request.get(`${BASE_URL}/api/issues/${id}`)).json()).status, {
        timeout: 15000,
      })
      .toBe('in_progress');
    await expect(
      page.getByTestId('kanban-column-in_progress').getByTestId(`kanban-card-${id}`),
    ).toBeVisible();
    // The drag did not open the bead.
    await expect(page.getByTestId('bead-editor').filter({ hasText: id })).toHaveCount(0);
  });

  test('(f) an old saved layout migrates to a full Capture, not a blank screen', async ({
    page,
  }) => {
    await page.goto('/');
    await page.evaluate(() => {
      localStorage.clear();
      const old = [
        { i: 'beadList', x: 0, y: 0, w: 7, h: 10 },
        { i: 'beadDetail', x: 7, y: 0, w: 7, h: 10 },
        { i: 'canvas', x: 14, y: 0, w: 9, h: 10 },
        { i: 'view', x: 0, y: 10, w: 26, h: 10 },
      ];
      localStorage.setItem(
        'loupe-panel-layout-v3',
        JSON.stringify({ xl: old, lg: old, md: old, sm: old }),
      );
      localStorage.setItem(
        'loupe-panel-visibility-v1',
        JSON.stringify({ beadList: true, beadDetail: true, canvas: true, view: true }),
      );
    });
    await page.goto('/');
    await expect.poll(() => visiblePanels(page)).toEqual(['beadDetail', 'beadList', 'canvas']);
    await expect.poll(() => litViews(page)).toEqual(['nav-capture']);
    expect(await page.evaluate(() => localStorage.getItem('loupe-views-v1') !== null)).toBe(true);
  });
});
