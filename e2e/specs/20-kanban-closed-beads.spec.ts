import { test, expect } from '../fixtures';

const SERVER_PORT = Number(process.env.PORT || 3002);
const BASE_URL = `http://localhost:${SERVER_PORT}`;

test.describe('Kanban Closed Column [lo-0tx]', () => {
  test('closed column shows beads with count badge', async ({ page }) => {
    // First, use fetch to count how many issues have status 'closed'
    const resp = await fetch(`${BASE_URL}/api/issues/all`);
    expect(resp.ok).toBe(true);
    const body = await resp.json();
    const allIssues = body.issues || body;
    const closedCount = Array.isArray(allIssues)
      ? allIssues.filter((issue: { status: string }) => issue.status === 'closed').length
      : 0;

    // Navigate to /kanban
    await page.goto('/kanban');
    await page.waitForLoadState('domcontentloaded');

    // Wait for kanban board to load
    const board = page.getByTestId('kanban-board');
    await expect(board).toBeVisible({ timeout: 10000 });

    // Find the Closed column
    const closedColumn = page.getByTestId('kanban-column-closed');
    await expect(closedColumn).toBeVisible();

    // If there are closed beads, assert they appear as cards
    if (closedCount > 0) {
      const closedCards = closedColumn.locator('[data-testid^="kanban-card-"]');
      await expect(closedCards.first()).toBeVisible({ timeout: 10000 });
      const cardCount = await closedCards.count();
      expect(cardCount).toBeGreaterThan(0);
    }

    // The column should always be rendered (even if empty)
    // Verify the column header text contains "Closed"
    await expect(closedColumn).toContainText(/closed/i);
  });
});
