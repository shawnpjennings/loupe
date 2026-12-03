import { test, expect } from '../fixtures';
import { gotoKanbanWithCards } from '../helpers/goto-kanban';
import { resetShellStorage } from '../helpers/reset-shell-storage';

/**
 * lo-2l88 — the kanban hover popover must dismiss when the mouse leaves the card.
 *
 * The component logic (KanbanCard SortableCard) is correct: onMouseLeave clears
 * the hover timer and sets hoverVisible=false, and the popover is
 * pointer-events-none. The original lo-fb1 assertion *looked* like it failed to
 * dismiss, but it was hovering `h2:has-text("Board")` — an element that does not
 * exist — so the mouse never left the card. This regression test moves the mouse
 * to a real off-card location and asserts the popover hides.
 */
test.describe('Kanban hover popover dismiss-on-mouse-away [lo-2l88]', () => {
  test.beforeEach(async ({ page }) => {
    await resetShellStorage(page);
    await gotoKanbanWithCards(page);
  });

  test('popover hides once the pointer moves off the card', async ({ page }) => {
    const firstCard = page.locator('[data-testid^="kanban-card-"]').first();
    const beadId = (await firstCard.getAttribute('data-testid'))?.replace('kanban-card-', '') ?? '';

    await firstCard.hover();
    const popover = page.getByTestId(`kanban-hover-popover-${beadId}`);
    await expect(popover).toBeVisible({ timeout: 5000 });

    // Move the pointer to the top-left corner — clearly off the card (and off the
    // pointer-events-none popover), which fires the card's onMouseLeave.
    await page.mouse.move(0, 0);

    await expect(popover).not.toBeVisible({ timeout: 3000 });
  });

  test('re-hovering after dismissal shows the popover again', async ({ page }) => {
    const firstCard = page.locator('[data-testid^="kanban-card-"]').first();
    const beadId = (await firstCard.getAttribute('data-testid'))?.replace('kanban-card-', '') ?? '';
    const popover = page.getByTestId(`kanban-hover-popover-${beadId}`);

    await firstCard.hover();
    await expect(popover).toBeVisible({ timeout: 5000 });
    await page.mouse.move(0, 0);
    await expect(popover).not.toBeVisible({ timeout: 3000 });

    // Hover again — popover comes back (hover timer + state reset correctly).
    await firstCard.hover();
    await expect(popover).toBeVisible({ timeout: 5000 });
  });
});
