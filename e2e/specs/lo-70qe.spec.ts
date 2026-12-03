import type { Page } from '@playwright/test';
import { test, expect } from '../fixtures';
import { resetShellStorage } from '../helpers/reset-shell-storage';
import { LIST_VISIBLE_TIMEOUT } from '../helpers/wait-for-bead';

/**
 * lo-70qe — Detail and Canvas could not be dragged in any view. They are the
 * keep-alive panels (lo-41lp): their content is portaled into a host inside the
 * grid slot, and React delivers a portal's events along its React parent (the
 * shell), so react-grid-layout's DraggableCore never saw the header mousedown.
 * Every visible panel in every view is dragged by its header here, so no panel
 * can silently lose dragging again.
 */
const VIEWS = [
  { url: '/', panels: ['beadDetail', 'beadList', 'canvas'] },
  { url: '/focus', panels: ['canvas'] },
  { url: '/list', panels: ['beadDetail', 'table'] },
  { url: '/kanban', panels: ['beadDetail', 'kanban'] },
  { url: '/mission', panels: ['mission'] },
] as const;

const gridTransform = (page: Page, id: string): Promise<string> =>
  page
    .locator(`[data-panel-id="${id}"]`)
    .evaluate((el) => (el.closest('.react-grid-item') as HTMLElement | null)?.style.transform ?? '');

test.describe('lo-70qe — every visible panel drags by its header', () => {
  test.use({ viewport: { width: 1600, height: 1000 } });

  for (const view of VIEWS) {
    for (const id of view.panels) {
      test(`${view.url} — ${id} moves when its header is dragged`, async ({ page }) => {
        await resetShellStorage(page);
        await page.goto(view.url);
        await expect(page.getByTestId('view-nav-group')).toBeVisible({ timeout: LIST_VISIBLE_TIMEOUT });
        const panel = page.locator(`[data-panel-id="${id}"]`);
        await expect(panel).toBeVisible();

        const handle = panel.locator('.panel-drag-handle').first();
        const box = await handle.boundingBox();
        expect(box, `${id} has a drag header`).not.toBeNull();
        const before = await gridTransform(page, id);

        // Press on the header's title area (not a button), move in steps, release.
        await page.mouse.move(box!.x + 24, box!.y + box!.height / 2);
        await page.mouse.down();
        await page.mouse.move(box!.x + 90, box!.y + box!.height / 2 + 140, { steps: 12 });
        await page.mouse.up();

        await expect.poll(() => gridTransform(page, id)).not.toBe(before);
      });
    }
  }

  test('a press inside Detail does not drag it, and brings it in front of Canvas', async ({ page }) => {
    await resetShellStorage(page);
    await page.goto('/');
    await expect(page.getByTestId('view-nav-group')).toBeVisible({ timeout: LIST_VISIBLE_TIMEOUT });
    const zOf = (id: string): Promise<number> =>
      page
        .locator(`[data-panel-id="${id}"]`)
        .evaluate((el) => Number((el.closest('.react-grid-item') as HTMLElement).style.zIndex || 0));

    await page.locator('[data-panel-id="canvas"] .panel-drag-handle').first().click({ position: { x: 24, y: 10 } });
    await expect.poll(() => zOf('canvas')).toBeGreaterThan(0);

    const before = await gridTransform(page, 'beadDetail');
    const input = page.locator('[data-panel-id="beadDetail"] input').first();
    const box = await input.boundingBox();
    await page.mouse.move(box!.x + 10, box!.y + box!.height / 2);
    await page.mouse.down();
    await page.mouse.move(box!.x + 80, box!.y + 120, { steps: 8 });
    await page.mouse.up();

    expect(await gridTransform(page, 'beadDetail')).toBe(before);
    await expect.poll(async () => (await zOf('beadDetail')) > (await zOf('canvas'))).toBe(true);
  });
});
