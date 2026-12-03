import { test, expect } from '../fixtures';
import { resetShellStorage } from '../helpers/reset-shell-storage';
import { bdDeleteTestBead } from '../helpers/bd-helpers';
import { TEST_WORKSPACE } from '../helpers/test-workspace';

/**
 * lo-bt29 — in the Table view, 4-char IDs (lo-7rbr) wrapped as "lo-" over
 * "7rbr": the hyphen is a break opportunity in an auto-width column. The ID
 * cell and its copy button are now whitespace-nowrap.
 */
const API = `http://127.0.0.1:${Number(process.env.PORT || 3013)}`;
const LONG_ID = 'lo-bt29wrap';

test.describe('lo-bt29 — Table ID cells stay on one line', () => {
  test.use({ viewport: { width: 1280, height: 900 } });

  // The suite's own workspace (lo-od5g) has 3-char and dotted demo ids; add one long id.
  test.beforeAll(async () => {
    const r = await fetch(`${API}/api/issues`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        id: LONG_ID,
        title: 'lo-bt29 long id',
        type: 'task',
        priority: 0,
        description: 'x',
      }),
      signal: AbortSignal.timeout(90_000),
    });
    if (r.status >= 300) throw new Error(`create failed: ${r.status} ${await r.text()}`);
  });

  test.afterAll(async () => {
    await bdDeleteTestBead(LONG_ID, TEST_WORKSPACE);
  });

  test('every ID (including 4-char and dotted IDs) renders at single-line height', async ({
    page,
  }) => {
    await resetShellStorage(page);
    await page.goto('/list');
    const cells = page.locator('[data-testid^="list-copy-id-"]');
    await expect(cells.first()).toBeVisible({ timeout: 30_000 });

    const rows = await cells.evaluateAll((els) =>
      els.map((el) => {
        const lh = parseFloat(getComputedStyle(el).lineHeight);
        return { id: el.textContent ?? '', h: el.getBoundingClientRect().height, lh };
      }),
    );
    expect(rows.every((r) => Number.isFinite(r.lh))).toBe(true);
    expect(rows.some((r) => /^[a-z]+-[a-z0-9]{4,}/.test(r.id))).toBe(true);
    const wrapped = rows.filter((r) => r.h > r.lh * 1.5).map((r) => r.id);
    expect(wrapped).toEqual([]);
  });
});
