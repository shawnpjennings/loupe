import type { Route } from '@playwright/test';
import { test, expect } from '../fixtures';
import { bdDeleteTestBead } from '../helpers/bd-helpers';
import { TEST_WORKSPACE } from '../helpers/test-workspace';

const API = `http://127.0.0.1:${Number(process.env.PORT || 3013)}`;
let twoShotId = '';

// A bead with two screenshots (the demo seed's images) in the suite's own workspace
// (lo-od5g); it used to borrow lo-aowh from the real tracker.
test.beforeAll(async () => {
  const r = await fetch(`${API}/api/issues`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      title: 'lo-6pdv two screenshots',
      type: 'bug',
      priority: 3,
      description:
        'Two shots.\n\n![one](docs/ticket_images/demo-leadership-lucas.png)\n![two](docs/ticket_images/demo-lunch-total-zero.png)',
    }),
    signal: AbortSignal.timeout(90_000),
  });
  if (r.status >= 300) throw new Error(`create failed: ${r.status} ${await r.text()}`);
  twoShotId = String(((await r.json()) as { id: string }).id);
});

test.afterAll(async () => {
  if (twoShotId) await bdDeleteTestBead(twoShotId, TEST_WORKSPACE);
});

/**
 * lo-6pdv — BeadEditor's 'full' variant (its own canvas layout) was dead code:
 * the only caller always passed variant="inspector". Removed, along with state
 * only it used (incl. an effect that re-fetched every active screenshot as a
 * data URL for a canvas the inspector never renders). The inspector editor
 * must still render title + screenshots, push a clicked screenshot onto the
 * CANVAS panel, and save. Writes are intercepted — nothing is persisted.
 */
test('bead editor still renders, opens screenshots on the canvas, and saves [lo-6pdv]', async ({
  page,
}) => {
  const puts: string[] = [];
  await page.route('**/api/**', (route: Route) => {
    const req = route.request();
    if (req.method() === 'GET') return route.continue();
    if (req.method() === 'PUT') {
      puts.push(new URL(req.url()).pathname);
      return route.fulfill({
        status: 500,
        contentType: 'application/json',
        body: '{"error":"intercepted"}',
      });
    }
    return route.abort();
  });

  await page.goto('/');
  await expect(page.getByTestId('right-sidebar')).toBeVisible({ timeout: 30_000 });
  // A bead with 2+ screenshots exercises the thumbnail strip.
  await page.evaluate(
    (id) => window.dispatchEvent(new CustomEvent('loupe:select-bead', { detail: { id } })),
    twoShotId,
  );
  await expect(page.getByTestId('bead-editor-title')).not.toHaveValue('', { timeout: 15_000 });
  await expect(page.getByTestId('bead-editor-screenshot-1')).toBeVisible({ timeout: 15_000 });

  // Clicking a screenshot pushes it onto the App-owned CANVAS panel.
  await page.getByTestId('bead-editor-screenshot-1').click();
  await expect(page.getByTestId('capture-canvas')).toBeVisible({ timeout: 10_000 });

  // Save still issues the update (answered with a fake 500 → editor shows the error).
  const title = page.getByTestId('bead-editor-title');
  await title.fill((await title.inputValue()) + ' ');
  await page.getByTestId('bead-editor-save').click();
  await expect.poll(() => puts).toContain(`/api/issues/${twoShotId}`);
});
