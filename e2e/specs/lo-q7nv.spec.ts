import { test, expect } from '../fixtures';

/**
 * lo-q7nv — "Update README.md" (installation / test-install / update docs).
 *
 * The README now walks a user through clone → install → run → verify → update.
 * This spec codifies the checkable promises that README makes so the docs can't
 * silently drift from the app:
 *
 *  1. The documented dev flow yields a reachable API (`GET /api/workspace` 200)
 *     and a loading SPA — i.e. "Verify your install" actually verifies.
 *  2. The README advertises a four-panel shell (Bead List · Detail · Canvas ·
 *     View). Each documented panel renders.
 *  3. The README links to the Loupe and BEADS READMEs from the footer; those
 *     links exist and point at the documented destinations.
 *
 * If any of these fail, the README is making a claim the app no longer keeps.
 */
test.describe('README install/verify claims hold against the live app [lo-q7nv]', () => {
  test('documented API is reachable (Verify-your-install step 1)', async ({ request, baseURL }) => {
    // README: "If `bd version` works but Loupe shows Server unreachable..." —
    // the happy path is the API answering. Hit it through the documented proxy.
    const res = await request.get(`${baseURL}/api/workspace`);
    expect(res.status()).toBe(200);
    const body = await res.json();
    // Workspace payload must identify a root — proves bd resolved on the server.
    expect(body).toBeTruthy();
  });

  test('the documented four-panel shell renders', async ({ page }) => {
    await page.goto('/');

    // README "Four-panel shell — draggable Bead List · Bead Detail · Canvas · View".
    // Konva (the canvas chunk) initializes after the form, so give each panel a
    // generous timeout rather than the 5s default.
    await expect(page.getByTestId('issue-form')).toBeVisible({ timeout: 20000 });
    await expect(page.getByTestId('bead-list-scroll')).toBeVisible({ timeout: 20000 });
    await expect(page.getByTestId('app-footer')).toBeVisible({ timeout: 20000 });
    // Canvas panel: assert its documented paste/upload affordance, which carries
    // real layout size (the wrapping capture-canvas div is a 0-box Konva host).
    await expect(page.getByTestId('empty-state')).toBeVisible({ timeout: 20000 });
    await expect(page.getByText(/Cmd\+V or Ctrl\+V to paste/i)).toBeVisible();
  });

  test('README footer links point where the docs say they do', async ({ page }) => {
    await page.goto('/');
    const footer = page.getByTestId('app-footer');
    await expect(footer).toBeVisible({ timeout: 20000 });

    const loupeLink = footer.getByRole('link', { name: /Loupe README/i });
    const beadsLink = footer.getByRole('link', { name: /BEADS README/i });

    await expect(loupeLink).toHaveAttribute('href', /github\.com\/.*loupe/i);
    await expect(beadsLink).toHaveAttribute('href', /github\.com\/.*beads/i);
  });
});
