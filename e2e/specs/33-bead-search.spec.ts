import { test, expect } from '../fixtures';

test.describe('Bead Search [lo-9py]', () => {
  test('search input is visible and filters beads by title', async ({ page }) => {
    await page.goto('/');

    const searchInput = page.getByTestId('bead-search-input');
    await expect(searchInput).toBeVisible({ timeout: 10000 });

    // Type a search query that matches a known bead
    await searchInput.fill('Canvas');

    // Result count should appear
    const resultCount = page.getByTestId('search-result-count');
    await expect(resultCount).toBeVisible();

    // At least one result should be visible in the accordion
    const issues = page.locator('[data-testid^="issue-"]');
    const count = await issues.count();
    expect(count).toBeGreaterThan(0);
  });

  test('search filters by bead ID', async ({ page }) => {
    await page.goto('/');

    const searchInput = page.getByTestId('bead-search-input');
    await expect(searchInput).toBeVisible({ timeout: 10000 });

    // Search by a bead ID prefix
    await searchInput.fill('lo-');

    // Should show results
    const issues = page.locator('[data-testid^="issue-"]');
    await expect(issues.first()).toBeVisible({ timeout: 5000 });
    const count = await issues.count();
    expect(count).toBeGreaterThan(0);
  });

  test('clear button resets search', async ({ page }) => {
    await page.goto('/');

    const searchInput = page.getByTestId('bead-search-input');
    await expect(searchInput).toBeVisible({ timeout: 10000 });

    await searchInput.fill('Canvas');
    await expect(page.getByTestId('search-result-count')).toBeVisible();

    // Click clear
    await page.getByTestId('bead-search-clear').click();

    // Search should be cleared
    await expect(searchInput).toHaveValue('');
    await expect(page.getByTestId('search-result-count')).not.toBeVisible();
  });

  test('no results shows message', async ({ page }) => {
    await page.goto('/');

    const searchInput = page.getByTestId('bead-search-input');
    await expect(searchInput).toBeVisible({ timeout: 10000 });

    await searchInput.fill('xyznonexistentbeadtitle999');

    await expect(page.getByText('No beads match your search')).toBeVisible();
  });

  test('empty sections hidden when searching', async ({ page }) => {
    await page.goto('/');

    const searchInput = page.getByTestId('bead-search-input');
    await expect(searchInput).toBeVisible({ timeout: 10000 });

    // Group by STATUS so there are at most four sections (open/in_progress/blocked/
    // closed); the accordion is dimension-driven now and defaults to PRIORITY, which
    // can have five sections. (lo-xwj0)
    await page.getByTestId('bead-sort-name-status').click();

    // Search for something specific: in the suite's seeded workspace (lo-od5g) only open
    // beads mention the pontoon boat.
    await searchInput.fill('pontoon');

    // Sections with zero matching beads should not be visible
    const accordion = page.getByTestId('bead-accordion');
    await expect(accordion).toBeVisible();

    // Count only the section wrappers (bead-section-<status>), not their child
    // count/toggle testids which share the `bead-section-` prefix.
    const statuses = ['open', 'in_progress', 'blocked', 'closed'];
    let visibleSections = 0;
    for (const s of statuses) {
      if (await page.getByTestId(`bead-section-${s}`).isVisible()) visibleSections++;
    }
    expect(visibleSections).toBeGreaterThan(0);
    // Sections with no match are hidden.
    await expect(page.getByTestId('bead-section-closed')).toBeHidden();
    await expect(page.getByTestId('bead-section-blocked')).toBeHidden();
  });
});
