import { test, expect } from '../fixtures';

/**
 * lo-75f7 — Relocate the live-status dot beside the workspace name and drop the
 * "BEADS" heading in the sidebar; show the workspace name beside the live dot in
 * the TABLE header.
 */
test.describe('Workspace name + live dot placement [lo-75f7]', () => {
  test('sidebar: live dot beside the workspace name, no BEADS heading', async ({ page }) => {
    await page.goto('/');

    const activeWs = page.getByTestId('active-workspace');
    await expect(activeWs).toBeVisible({ timeout: 20000 });
    // The live dot now lives beside the workspace name.
    await expect(activeWs.getByTestId('live-indicator')).toBeVisible();
    // The "Beads" heading is gone from the bead list.
    await expect(page.locator('[data-testid="recent-issues"] h2')).toHaveCount(0);
  });

  test('TABLE header shows the workspace name beside a live dot', async ({ page }) => {
    // App.workspaceName is driven by the active workspace from /api/workspace/list
    // (via WorkspaceSwitcher) — mock that (+ /api/workspace) so the TABLE name is
    // deterministic and storm-proof. (uppercase is CSS-only, so DOM text is lower.)
    const listRoute = /\/api\/workspace\/list(\?.*)?$/;
    const wsRoute = /\/api\/workspace(\?.*)?$/;
    await page.route(listRoute, (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          workspaces: [{ path: '/mock', name: 'mockws', active: true, valid: true }],
        }),
      }),
    );
    await page.route(wsRoute, (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          root: '/mock',
          beadsDir: '/mock/.beads',
          name: 'mockws',
          config: { screenshotDir: '', defaultTemplate: 'bug', defaultPriority: 2 },
        }),
      }),
    );

    await page.goto('/list');

    const tableWs = page.getByTestId('table-workspace');
    await expect(tableWs).toBeVisible({ timeout: 20000 });
    await expect(tableWs.getByTestId('table-live-indicator')).toBeVisible();
    await expect(tableWs).toContainText(/mockws/i, { timeout: 20000 });

    await page.unroute(wsRoute);
    await page.unroute(listRoute);
  });
});
