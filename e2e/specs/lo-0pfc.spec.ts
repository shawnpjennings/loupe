import { test, expect } from '../fixtures';

/**
 * lo-0pfc — Capitalization standard: text action buttons render ALL-CAPS
 * (implemented via a `uppercase` CSS class, so DOM text / accessible names are
 * unchanged); bead titles and other body content stay sentence case.
 */
test.describe('Button capitalization standard [lo-0pfc]', () => {
  test('action buttons render ALL-CAPS; bead row titles do not', async ({ page }) => {
    await page.goto('/');

    // Primary form action buttons.
    await expect(page.getByTestId('create-bead')).toHaveCSS('text-transform', 'uppercase');
    await expect(page.getByTestId('cancel-bead')).toHaveCSS('text-transform', 'uppercase');

    // DOM text is preserved (CSS-only) — accessible name still "Create Bead".
    await expect(page.getByRole('button', { name: 'Create Bead' })).toBeVisible();

    // Body content — a bead row title — must NOT be uppercased.
    const sidebar = page.getByTestId('recent-issues');
    const firstTitle = sidebar.locator('[data-testid^="issue-"] span.text-xs.font-body').first();
    await expect(firstTitle).toBeVisible({ timeout: 15000 });
    await expect(firstTitle).not.toHaveCSS('text-transform', 'uppercase');

    // Shared filter chip (filterToggleButtonClass helper). The ready-filter chip
    // moved off /list onto the Kanban filter bar (lo-cwvm); it still uppercases.
    await page.goto('/kanban');
    await expect(page.getByTestId('filter-ready')).toHaveCSS('text-transform', 'uppercase');
  });

  test('bead editor + table filter buttons render ALL-CAPS', async ({ page }) => {
    await page.goto('/');

    // Open a bead → editor action buttons.
    const sidebar = page.getByTestId('recent-issues');
    const firstIssue = sidebar.locator('[data-testid^="issue-"]').first();
    await expect(firstIssue).toBeVisible({ timeout: 15000 });
    await firstIssue.locator('span.text-xs.font-body').click();
    await expect(page.getByTestId('bead-editor')).toBeVisible({ timeout: 5000 });
    await expect(page.getByTestId('bead-editor-save')).toHaveCSS('text-transform', 'uppercase');
    await expect(page.getByTestId('bead-editor-delete')).toHaveCSS('text-transform', 'uppercase');

    // Table view status filter chips (lo-eadm) — the sort-row redesign replaced
    // the old filter-status-* chips with list-chip-* status chips; still ALL-CAPS.
    await page.goto('/list');
    await expect(page.getByTestId('list-chip-open')).toHaveCSS('text-transform', 'uppercase');
  });
});
