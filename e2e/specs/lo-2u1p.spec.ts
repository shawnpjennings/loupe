import type { Page, Route } from '@playwright/test';
import { test, expect } from '../fixtures';
import { pasteColoredImage } from '../helpers/paste-image';

/**
 * lo-2u1p — WorkspaceSwitcher reports the active workspace on EVERY load,
 * including the first; App treated that as a switch and wiped the open bead,
 * canvas slots and saved images. /api/workspace/list can resolve after the
 * list is usable, so a bead opened (or a screenshot pasted) in the first
 * seconds after load vanished — the lo-pxcv flake. Now only a real switch
 * (known previous workspace, different path) resets.
 *
 * Nothing touches the server's real active workspace: the list response is
 * delayed / rewritten in the browser via page.route. Writes are aborted.
 */
async function firstBeadId(page: Page): Promise<string> {
  const row = page.locator('[data-testid^="issue-lo-"]').first();
  await expect(row).toBeVisible({ timeout: 30_000 });
  return ((await row.getAttribute('data-testid')) ?? '').replace('issue-', '');
}

async function selectBead(page: Page, id: string): Promise<void> {
  await page.evaluate(
    (beadId) =>
      window.dispatchEvent(new CustomEvent('loupe:select-bead', { detail: { id: beadId } })),
    id,
  );
  await expect(page.getByTestId('bead-editor-title')).not.toHaveValue('', { timeout: 15_000 });
}

test.describe('Initial workspace load does not wipe the capture state [lo-2u1p]', () => {
  test('a bead opened before /api/workspace/list resolves stays open', async ({ page }) => {
    let release!: () => void;
    const listGate = new Promise<void>((r) => (release = r));
    await page.route('**/api/**', async (route: Route) => {
      const req = route.request();
      if (req.method() !== 'GET') return route.abort();
      if (new URL(req.url()).pathname === '/api/workspace/list') await listGate;
      return route.continue();
    });

    await page.goto('/');
    const id = await firstBeadId(page);
    await selectBead(page, id);

    // Now let the workspace list land — this used to fire the reset.
    release();
    await expect(page.getByTestId('workspace-name')).toBeVisible({ timeout: 15_000 });
    await page.waitForTimeout(1_500);

    await expect(page.getByTestId('bead-editor')).toBeVisible();
    await expect(page.getByTestId('bead-editor-title')).not.toHaveValue('');
  });

  test('a screenshot pasted before the list resolves stays on the canvas', async ({ page }) => {
    let release!: () => void;
    const listGate = new Promise<void>((r) => (release = r));
    await page.route('**/api/**', async (route: Route) => {
      const req = route.request();
      if (req.method() !== 'GET') return route.abort();
      if (new URL(req.url()).pathname === '/api/workspace/list') await listGate;
      return route.continue();
    });

    await page.goto('/');
    await pasteColoredImage(page, '#3366cc');
    await expect(page.getByTestId('capture-canvas')).toBeVisible();

    release();
    await expect(page.getByTestId('workspace-name')).toBeVisible({ timeout: 15_000 });
    await page.waitForTimeout(1_500);
    await expect(page.getByTestId('capture-canvas')).toBeVisible();
    await expect(page.getByTestId('empty-state')).toHaveCount(0);
  });

  test('a real switch to a different workspace still resets the canvas and selection', async ({
    page,
  }) => {
    let switched = false;
    await page.route('**/api/**', async (route: Route) => {
      const req = route.request();
      if (req.method() !== 'GET') return route.abort();
      if (switched && new URL(req.url()).pathname === '/api/workspace/list') {
        // Same list, but a different workspace is now active (browser-only fake).
        const real = await route.fetch();
        const body = (await real.json()) as { workspaces: Array<Record<string, unknown>> };
        body.workspaces = [
          ...body.workspaces.map((w) => ({ ...w, active: false })),
          {
            ...body.workspaces[0],
            path: '/tmp/lo-2u1p-other',
            name: 'lo-2u1p-other',
            active: true,
          },
        ];
        return route.fulfill({ response: real, json: body });
      }
      return route.continue();
    });

    await page.goto('/');
    await expect(page.getByTestId('workspace-name')).toBeVisible({ timeout: 30_000 });
    await pasteColoredImage(page, '#cc3366');
    await expect(page.getByTestId('capture-canvas')).toBeVisible();

    switched = true;
    await page.evaluate(() => window.dispatchEvent(new Event('focus'))); // switcher refetches
    await expect(page.getByTestId('workspace-name')).toHaveText(/lo-2u1p-other/i, {
      timeout: 15_000,
    });
    await expect(page.getByTestId('empty-state')).toBeVisible({ timeout: 10_000 });
  });
});
