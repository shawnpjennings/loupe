import { expect, type Page } from '@playwright/test';

/** Open kanban view and wait until the board has at least one card. */
export async function gotoKanbanWithCards(page: Page): Promise<void> {
  await page.goto('/kanban');
  const board = page.getByTestId('kanban-board');
  await expect(board).toBeVisible({ timeout: 15_000 });
  await board.scrollIntoViewIfNeeded();
  await expect(page.locator('[data-testid^="kanban-card-"]').first()).toBeVisible({
    timeout: 25_000,
  });
}
