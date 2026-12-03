import { test, expect } from '../fixtures';

/**
 * lo-89k3 — Board (Kanban) redesign from the Claude Design mockup:
 *   • each lane is a box with a status-colored top border (blocked = red)
 *   • cards lead with a token priority dot + id + relative age
 * dnd-kit drag-drop and the filter bar are preserved (unchanged testids).
 */
test.describe('Board redesign [lo-89k3]', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
    await expect(page.getByTestId('issue-form')).toBeVisible({ timeout: 20000 });
    await page.goto('/kanban');
    await expect(page.getByTestId('kanban-column-open')).toBeVisible({ timeout: 20000 });
  });

  test('lanes are boxes with a status-colored top border', async ({ page }) => {
    const blockedLane = page.getByTestId('kanban-lane-blocked');
    const openLane = page.getByTestId('kanban-lane-open');
    await expect(blockedLane).toBeVisible();
    await expect(openLane).toBeVisible();
    const [blockedTop, openTop] = await Promise.all([
      blockedLane.evaluate((el) => getComputedStyle(el).borderTopColor),
      openLane.evaluate((el) => getComputedStyle(el).borderTopColor),
    ]);
    // blocked lane carries a distinct (red) accent, different from the neutral open lane
    expect(blockedTop).not.toBe(openTop);
    expect(blockedTop).not.toBe('rgba(0, 0, 0, 0)');
  });

  test('cards lead with a token priority dot', async ({ page }) => {
    // beforeEach only waits for the column shell to mount; cards populate from
    // async board data a beat later. Wait for a card, then assert its dot — using
    // the same generous budget the lane test uses so the check isn't racing load.
    await expect(page.locator('[data-testid^="kanban-card-"]').first()).toBeVisible({
      timeout: 20000,
    });
    await expect(page.locator('[data-testid^="kanban-priority-dot-"]').first()).toBeVisible({
      timeout: 20000,
    });
  });
});
