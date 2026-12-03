import { test, expect } from '../fixtures';
import { useFixtureBoard, openBoard, dragCardOver } from '../helpers/kanban-drag';

/**
 * lo-nfhz — with the default rectIntersection over every droppable, a drop
 * onto a column that already had cards resolved to a CARD id (ignored by
 * handleDragEnd) and a collapsed column never won the overlap contest, so the
 * status never changed. Collision now resolves to columns only. Writes are
 * intercepted and recorded — no bead is changed.
 */
test.describe('Kanban drops change status on any column [lo-nfhz]', () => {
  // The board panel sits below the fold at the default 1280x720; drags need
  // the columns on screen.
  test.use({ viewport: { width: 1600, height: 1200 } });

  test.afterEach(async ({ page }) => {
    await page.evaluate(() => localStorage.removeItem('loupe-kanban-collapsed')).catch(() => {});
  });

  const cases: Array<{ name: string; target: string; collapsed: string[] }> = [
    { name: 'empty column', target: 'blocked', collapsed: [] },
    { name: 'column that already has cards', target: 'in_progress', collapsed: [] },
    { name: 'collapsed column', target: 'blocked', collapsed: ['blocked'] },
  ];

  for (const c of cases) {
    test(`dropping on a ${c.name} requests status=${c.target}`, async ({ page }) => {
      const writes = await useFixtureBoard(page);
      await openBoard(page, c.collapsed);
      await dragCardOver(page, 'kfx-open-1', c.target);
      await page.mouse.up();
      await expect.poll(() => writes.length).toBe(1);
      expect(writes[0].method).toBe('PUT');
      expect(writes[0].path).toBe('/api/issues/kfx-open-1');
      expect(JSON.parse(writes[0].body ?? '{}')).toEqual({ status: c.target });
    });
  }

  test('dropping back on the same column makes no write', async ({ page }) => {
    const writes = await useFixtureBoard(page);
    await openBoard(page);
    await dragCardOver(page, 'kfx-open-1', 'open');
    await page.mouse.up();
    await page.waitForTimeout(1000);
    expect(writes).toEqual([]);
  });
});
