import { test, expect } from '../fixtures';

/**
 * lo-39ur — The Board/Table view panel labelled itself twice: the panel header
 * (a span set by ViewPanel) plus a redundant inner <h2> ("Board" in KanbanBoard,
 * "List" in ListView). The inner heading was removed; the panel header is now the
 * single label.
 */
test.describe('No redundant inner view header [lo-39ur]', () => {
  test('Kanban: only the panel header labels the board', async ({ page }) => {
    await page.goto('/kanban');
    const board = page.getByTestId('kanban-board');
    await expect(board).toBeVisible({ timeout: 15000 });
    // The redundant inner "Board" heading is gone.
    await expect(board.getByRole('heading', { name: 'Board', exact: true })).toHaveCount(0);
    // The panel header still labels it (renamed Board → Kanban in lo-0539).
    await expect(page.getByTestId('kanban-panel')).toContainText('Kanban');
  });

  test('Table: only the panel header labels the table (no inner "List")', async ({ page }) => {
    await page.goto('/list');
    const list = page.getByTestId('list-view');
    await expect(list).toBeVisible({ timeout: 15000 });
    await expect(list.getByRole('heading', { name: 'List', exact: true })).toHaveCount(0);
    await expect(page.getByTestId('table-panel')).toContainText('Table');
  });
});
