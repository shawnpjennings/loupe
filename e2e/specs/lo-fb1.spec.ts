import { test, expect } from '../fixtures';
import { gotoKanbanWithCards } from '../helpers/goto-kanban';
import { resetShellStorage } from '../helpers/reset-shell-storage';

test.describe('lo-fb1: Kanban card hover preview', () => {
  test.beforeEach(async ({ page }) => {
    await resetShellStorage(page);
    await gotoKanbanWithCards(page);
  });

  test('kanban cards exist on the board', async ({ page }) => {
    const cards = page.locator('[data-testid^="kanban-card-"]');
    expect(await cards.count()).toBeGreaterThan(0);
  });

  test('hovering a card for 600ms shows a popover with bead details', async ({ page }) => {
    const firstCard = page.locator('[data-testid^="kanban-card-"]').first();
    const cardTestId = await firstCard.getAttribute('data-testid');
    const beadId = cardTestId?.replace('kanban-card-', '') ?? '';

    await firstCard.hover();

    const popover = page.getByTestId(`kanban-hover-popover-${beadId}`);
    await expect(popover).toBeVisible({ timeout: 5000 });
    await expect(popover.locator('code').first()).toContainText(beadId, { timeout: 5000 });

    const textContent = await popover.textContent();
    expect(textContent!.length).toBeGreaterThan(5);
  });

  // Dismiss-on-mouse-away moved to lo-2l88.spec.ts — the original assertion here
  // hovered a non-existent `h2:has-text("Board")`, so the mouse never left the
  // card and the hover timed out (it never actually tested dismissal).
});
