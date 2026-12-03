import { test, expect } from '../fixtures';

/**
 * lo-iuab — "a MISSION view that is the mission board full width" (Shawn,
 * 2026-10-03). Since lo-41lp the Mission view is a saved layout: the Mission
 * panel across the full width; /view/mission stays as an alias of /mission; an
 * unsaved bead form survives the round trip (Detail is kept mounted while
 * hidden); picking a bead opens Detail in place. Read-only: every non-GET
 * request is aborted.
 */
test.describe('Mission VIEW is the mission board full width [lo-iuab]', () => {
  test.use({ viewport: { width: 1600, height: 1000 } });

  test.beforeEach(async ({ page }) => {
    await page.route('**/api/**', (r) =>
      r.request().method() === 'GET' ? r.continue() : r.abort(),
    );
  });

  test('VIEW→Mission shows the board across the content width with no other panels', async ({
    page,
  }) => {
    await page.goto('/');
    await expect(page.getByTestId('issue-form')).toBeVisible({ timeout: 30_000 });
    await page.getByTestId('nav-mission').click();
    await expect(page).toHaveURL(/\/mission$/);
    const board = page.getByTestId('mission-control');
    await expect(board).toBeVisible({ timeout: 30_000 });
    const box = (await board.boundingBox())!;
    expect(box.width).toBeGreaterThan(1600 * 0.9);
    await expect(page.getByTestId('issue-form')).toBeHidden();
    await expect(page.getByTestId('nav-mission')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('nav-capture')).toHaveAttribute('aria-pressed', 'false');
  });

  test('the old /view/mission URL still opens the Mission view', async ({ page }) => {
    await page.goto('/view/mission');
    await expect(page.getByTestId('mission-control')).toBeVisible({ timeout: 30_000 });
    await expect(page.getByTestId('nav-mission')).toHaveAttribute('aria-pressed', 'true');
  });

  test('Capture brings the panels back with an unsaved form intact', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByTestId('issue-form')).toBeVisible({ timeout: 30_000 });
    await page.getByTestId('issue-title').fill('lo-iuab half-typed title');
    await page.getByTestId('nav-mission').click();
    await expect(page.getByTestId('mission-control')).toBeVisible({ timeout: 30_000 });
    await page.getByTestId('nav-capture').click();
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByTestId('issue-form')).toBeVisible();
    await expect(page.getByTestId('issue-title')).toHaveValue('lo-iuab half-typed title');
    const formBox = (await page.getByTestId('issue-form').boundingBox())!;
    expect(formBox.width).toBeGreaterThan(200); // grid re-laid out at its real width
  });

  test('selecting a bead in the Mission view opens it in Detail, in place', async ({ page }) => {
    await page.goto('/mission');
    const row = page.locator('[data-testid^="mission-bead-"]').first();
    await expect(row).toBeVisible({ timeout: 30_000 });
    const id = ((await row.getAttribute('data-testid')) ?? '').replace('mission-bead-', '');
    await row.click();
    await expect(page).toHaveURL(/\/mission$/);
    await expect(page.getByTestId('bead-editor')).toBeVisible({ timeout: 15_000 });
    // Detail on demand keeps the Mission view lit (lo-41lp).
    await expect(page.getByTestId('nav-mission')).toHaveAttribute('aria-pressed', 'true');
    expect(id).toMatch(/^[a-z0-9]+-[\w.]+$/);
  });

  test('the Mission panel can also be added beside the Capture panels', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByTestId('issue-form')).toBeVisible({ timeout: 30_000 });
    await page.getByTestId('panel-toggle-mission').click();
    await expect(page.getByTestId('mission-panel')).toBeVisible();
    await expect(page.getByTestId('issue-form')).toBeVisible();
    // A temporary mix: no VIEW is lit.
    await expect(page.locator('[data-testid="view-nav-group"] [aria-pressed="true"]')).toHaveCount(0);
  });
});
