import { test, expect } from '../fixtures';
import { useFixtureBoard, openBoard, dragCardOver } from '../helpers/kanban-drag';

/**
 * lo-k9no — the Kanban drag-over highlight (KanbanColumn isOver) never showed:
 * the board sits in a react-grid-layout panel positioned with a CSS transform,
 * so the position:fixed DragOverlay (and the collision rect dnd-kit derives
 * from it) was offset far from the pointer. The overlay is now portaled to
 * <body>. Writes are intercepted — no bead is changed.
 */
test.describe('Kanban drag-over highlight [lo-k9no]', () => {
  // The board panel sits below the fold at the default 1280x720; drags need
  // the columns on screen.
  test.use({ viewport: { width: 1600, height: 1200 } });

  test.afterEach(async ({ page }) => {
    await page.evaluate(() => localStorage.removeItem('loupe-kanban-collapsed')).catch(() => {});
  });

  test('the drag overlay follows the pointer (not offset by the panel transform)', async ({
    page,
  }) => {
    await useFixtureBoard(page);
    await openBoard(page);
    await dragCardOver(page, 'kfx-open-1', 'blocked');
    const pointer = await page.getByTestId('kanban-column-blocked').boundingBox();
    const overlay = await page
      .locator('[data-testid="kanban-card-kfx-open-1"].shadow-lg')
      .boundingBox();
    expect(pointer && overlay).toBeTruthy();
    // Overlay sits within the target column's horizontal span, on screen.
    expect(overlay!.x + overlay!.width / 2).toBeGreaterThan(pointer!.x - overlay!.width);
    expect(overlay!.x).toBeLessThan(pointer!.x + pointer!.width);
    expect(overlay!.y).toBeLessThan(page.viewportSize()!.height);
    await page.keyboard.press('Escape');
    await page.mouse.up();
  });

  test('an expanded column shows the wash highlight while a card is over it', async ({ page }) => {
    await useFixtureBoard(page);
    await openBoard(page);
    await dragCardOver(page, 'kfx-open-1', 'blocked');
    const column = page.getByTestId('kanban-column-blocked').first();
    await expect(column).toHaveClass(/bg-shell-wash\/50/);
    await page.keyboard.press('Escape');
    await page.mouse.up();
    await expect(column).not.toHaveClass(/bg-shell-wash\/50/);
  });

  test('a collapsed column shows the border highlight while a card is over it', async ({
    page,
  }) => {
    await useFixtureBoard(page);
    await openBoard(page, ['blocked']);
    await dragCardOver(page, 'kfx-open-1', 'blocked');
    await expect(page.getByTestId('kanban-column-blocked').first()).toHaveClass(
      /border-shell-fg\/40/,
    );
    await page.keyboard.press('Escape');
    await page.mouse.up();
  });
});
