import { test, expect } from '../fixtures';

/**
 * lo-cnh — Mission Control view: one column per registered workspace with status
 * accordions. Backend fans out across all registered workspaces in parallel
 * (GET /api/workspace/mission-control) WITHOUT switching the active workspace.
 */

const SERVER_PORT = Number(process.env.PORT || 3002);
const API_BASE = `http://localhost:${SERVER_PORT}`;

test.describe('Mission Control [lo-cnh]', () => {
  test('GET /api/workspace/mission-control returns per-workspace bead lists', async ({
    request,
  }) => {
    const res = await request.get(`${API_BASE}/api/workspace/mission-control`);
    expect(res.ok()).toBe(true);
    const json = (await res.json()) as {
      workspaces: { path: string; name: string; active: boolean; beads: unknown[] }[];
    };
    expect(Array.isArray(json.workspaces)).toBe(true);
    // The loupe workspace is registered and active during tests.
    const loupe = json.workspaces.find((w) => w.name === 'loupe');
    expect(loupe, 'loupe workspace present').toBeTruthy();
    expect(loupe!.active).toBe(true);
    expect(Array.isArray(loupe!.beads)).toBe(true);
  });

  test('the Mission view opens with one column per workspace + active dot', async ({
    page,
  }) => {
    await page.goto('/');
    await page.getByTestId('nav-mission').click();
    await expect(page).toHaveURL(/\/mission$/);

    const mc = page.getByTestId('mission-control');
    await expect(mc).toBeVisible({ timeout: 20000 });

    // At least one workspace column, and the active one carries the live dot.
    const columns = page.locator('[data-testid^="mission-column-"]:not([data-testid*="error"])');
    expect(await columns.count()).toBeGreaterThan(0);
    await expect(page.locator('[data-testid^="mission-active-dot-"]').first()).toBeVisible();
  });

  test('a failed workspace fetch renders a per-column error state (mocked)', async ({ page }) => {
    await page.route('**/api/workspace/mission-control', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          workspaces: [
            {
              path: '/tmp/alpha',
              name: 'alpha',
              active: true,
              beads: [
                {
                  id: 'al-1',
                  title: 'Open one',
                  status: 'open',
                  priority: '2',
                  type: 'task',
                  labels: [],
                },
                {
                  id: 'al-2',
                  title: 'Done one',
                  status: 'closed',
                  priority: '2',
                  type: 'task',
                  labels: [],
                },
              ],
            },
            {
              path: '/tmp/beta',
              name: 'beta',
              active: false,
              beads: [],
              error: 'Dolt unreachable',
            },
            { path: '/tmp/empty', name: 'empty', active: false, beads: [] },
          ],
        }),
      });
    });

    await page.goto('/mission');
    await expect(page.getByTestId('mission-control')).toBeVisible({ timeout: 20000 });

    // Error column shows its error state; empty column shows "No beads".
    await expect(page.getByTestId('mission-column-error-beta')).toBeVisible();
    await expect(page.getByTestId('mission-column-error-beta')).toContainText('Dolt unreachable');
    await expect(page.getByTestId('mission-column-empty')).toContainText('No beads');

    // Alpha: OPEN accordion is expanded by default and lists its bead; CLOSED is
    // collapsed by default (count visible, bead hidden until expanded).
    await expect(page.getByTestId('mission-bead-al-1')).toBeVisible();
    await expect(page.getByTestId('mission-bead-al-2')).toHaveCount(0);
    await page.getByTestId('mission-status-alpha-closed').click();
    await expect(page.getByTestId('mission-bead-al-2')).toBeVisible();
  });

  test('clicking a bead opens it in the editor', async ({ page }) => {
    await page.goto('/mission');
    await expect(page.getByTestId('mission-control')).toBeVisible({ timeout: 20000 });

    const firstBead = page.locator('[data-testid^="mission-bead-"]').first();
    await expect(firstBead).toBeVisible({ timeout: 20000 });
    await firstBead.click();

    // The bead editor mounts in the detail panel.
    await expect(page.getByTestId('bead-editor')).toBeVisible({ timeout: 15000 });
  });
});
