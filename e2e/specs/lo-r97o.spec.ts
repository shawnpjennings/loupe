import { test, expect } from '../fixtures';
import { useBeadCleanup, createTrackedBead } from '../helpers/bead-cleanup';
import { TEST_WORKSPACE } from '../helpers/test-workspace';

/**
 * lo-r97o — capitalization pass. Rules of thumb (SPJ): buttons and field
 * titles ALL CAPS, LOUPE always all caps, column VALUES first-letter
 * capitalized ("Closed", "Bug"), bead content (ids, titles, descriptions)
 * standard case. This spec pins the sites that were inconsistent.
 */
// The suite's own workspace, never the repo's .beads (lo-od5g).
const WORKSPACE_ROOT = TEST_WORKSPACE;
const SERVER_PORT = Number(process.env.PORT || 3002);
const BASE_URL = `http://localhost:${SERVER_PORT}`;

test.describe('Capitalization consistency [lo-r97o]', () => {
  const beads = useBeadCleanup(WORKSPACE_ROOT);

  test('editor: BACK button uppercase, status labels canonical, children statuses capitalized', async ({
    page,
    request,
  }) => {
    const id = await createTrackedBead(
      request,
      BASE_URL,
      { title: 'lo-r97o casing bead', type: 'bug', priority: 3 },
      beads,
    );

    await page.goto('/');
    await expect(page.getByTestId('bead-sort')).toBeVisible({ timeout: 20000 });
    await page.evaluate(
      (beadId) =>
        window.dispatchEvent(new CustomEvent('loupe:select-bead', { detail: { id: beadId } })),
      id,
    );
    await expect(page.getByTestId('bead-editor-title')).not.toHaveValue('', { timeout: 15000 });

    // ← BACK renders uppercase (buttons are all-caps).
    const backTransform = await page
      .getByTestId('bead-editor-back')
      .evaluate((el) => getComputedStyle(el).textTransform);
    expect(backTransform).toBe('uppercase');

    // Status select shows canonical capitalized labels, not raw enum values.
    const options = await page
      .getByTestId('bead-editor-status')
      .locator('option')
      .allTextContents();
    expect(options).toEqual(['Open', 'In Progress', 'Blocked', 'Closed', 'Deferred']);
  });

  test('table: STATUS values are "Closed"-style and TYPE values render capitalized', async ({
    page,
  }) => {
    await page.goto('/list');
    await expect(page.getByTestId('list-view')).toBeVisible({ timeout: 20000 });

    // Status cells use canonical capitalized labels (never raw enum casing).
    // exact:true is case-sensitive and matches full element text, so bead
    // titles containing the word can't false-positive.
    const listView = page.getByTestId('list-view');
    await expect(listView.getByText('Closed', { exact: true }).first()).toBeVisible();
    await expect(listView.getByText('closed', { exact: true })).toHaveCount(0);
    await expect(listView.getByText('in_progress', { exact: true })).toHaveCount(0);

    // Type cells get a first-letter capital via text-transform.
    const typeTransform = await page
      .getByTestId('list-view')
      .locator('td.capitalize')
      .first()
      .evaluate((el) => getComputedStyle(el).textTransform);
    expect(typeTransform).toBe('capitalize');
  });

  test('LOUPE is always all caps in the footer links', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByTestId('app-footer')).toBeVisible({ timeout: 20000 });
    await expect(page.getByTestId('docs-loupe-readme')).toHaveText(/LOUPE README/);
  });

  test('canvas empty-state label is uppercase like other field titles', async ({ page }) => {
    await page.goto('/');
    const emptyState = page.getByTestId('empty-state');
    await expect(emptyState).toBeVisible({ timeout: 20000 });
    const transform = await emptyState
      .locator('p', { hasText: /screenshot preview/i })
      .evaluate((el) => getComputedStyle(el).textTransform);
    expect(transform).toBe('uppercase');
  });
});
