import type { Page } from '@playwright/test';
import { test, expect } from '../fixtures';
import { resetShellStorage } from '../helpers/reset-shell-storage';

/**
 * lo-vity — dead Lens fallbacks (ViewPanel's empty state, unused PANEL_LABELS)
 * were removed by lo-41lp, which replaced the Lens panel with real Table,
 * Kanban and Mission panels. Guard the behaviour the bead protected: each
 * content view opens a correctly titled panel, and Capture shows no empty one.
 */
const visiblePanels = (page: Page): Promise<string[]> =>
  page.evaluate(() =>
    [...document.querySelectorAll('[data-panel-id]')]
      .filter((el) => el.getBoundingClientRect().width > 0)
      .map((el) => el.getAttribute('data-panel-id') ?? '')
      .sort(),
  );

const panelTitle = (page: Page, id: string): Promise<string> =>
  page.evaluate(
    (id) =>
      (document.querySelector(`[data-panel-id="${id}"]`)?.closest('.react-grid-item')?.textContent ?? '').trim(),
    id,
  );

test.describe('lo-vity — content views open titled panels; no empty Lens panel', () => {
  test.use({ viewport: { width: 1600, height: 1000 } });

  test.beforeEach(async ({ page }) => {
    await resetShellStorage(page);
    await page.goto('/');
    await expect(page.getByTestId('view-nav-group')).toBeVisible({ timeout: 20_000 });
  });

  for (const [button, panel, title] of [
    ['nav-table', 'table', 'Table'],
    ['nav-kanban', 'kanban', 'Kanban'],
    ['nav-mission', 'mission', 'Mission'],
  ] as const) {
    test(`${title} opens a panel titled ${title}`, async ({ page }) => {
      await page.getByTestId(button).click();
      await expect.poll(() => visiblePanels(page)).toContain(panel);
      await expect.poll(() => panelTitle(page, panel)).toMatch(new RegExp(`^${title}`));
      await expect(page.getByText('Use Kanban or Table in the header')).toHaveCount(0);
    });
  }

  test('Capture shows exactly List, Detail and Canvas', async ({ page }) => {
    await expect.poll(() => visiblePanels(page)).toEqual(['beadDetail', 'beadList', 'canvas']);
  });
});
