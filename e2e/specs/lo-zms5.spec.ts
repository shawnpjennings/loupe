import { test, expect } from '../fixtures';
import { useBeadCleanup, createTrackedBead } from '../helpers/bead-cleanup';
import { resetShellStorage } from '../helpers/reset-shell-storage';
import { TEST_WORKSPACE } from '../helpers/test-workspace';

/**
 * lo-zms5 — the List panel grouped by priority labelled the P4 section "4":
 * PRIORITY_VALUES stopped at P3, so a P4 bead fell into the catch-all section
 * whose label is the raw value. Every priority 0–4 now reads P<n>.
 */
// The suite's own workspace, never the repo's .beads (lo-od5g).
const WORKSPACE_ROOT = TEST_WORKSPACE;
const API = `http://127.0.0.1:${Number(process.env.PORT || 3002)}`;

test.describe('lo-zms5 — List priority headers read P0–P4', () => {
  const beads = useBeadCleanup(WORKSPACE_ROOT);
  let id = '';

  test.beforeAll(async ({ request }) => {
    id = await createTrackedBead(
      request,
      API,
      { title: `lo-zms5 P4 probe ${Date.now()}`, type: 'task', priority: 4 },
      beads,
    );
  });

  test('the P4 group header reads P4 like the others', async ({ page }) => {
    await resetShellStorage(page);
    await page.addInitScript(() => localStorage.setItem('loupe-bead-sort-dim', 'priority'));
    await page.goto('/');
    await expect(page.getByTestId(`bead-row-title-${id}`)).toBeAttached({ timeout: 30_000 });

    for (const p of ['0', '1', '2', '3', '4']) {
      const label = page.getByTestId(`bead-section-toggle-${p}`).locator('span.flex-1');
      await expect(label).toHaveText(`P${p}`);
    }
  });
});
