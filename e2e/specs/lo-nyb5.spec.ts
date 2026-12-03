import { test, expect } from '../fixtures';

/**
 * lo-nyb5 — two design tweaks from the annotated screenshot:
 *   1. the LIST-panel workspace name is a mono nameplate (IBM Plex Mono),
 *      not big Sora caps.
 *   2. the acceptance-criteria rows are label-on-top (tiny label above a
 *      full-width input), not label-on-the-side.
 */
test.describe('Bead detail / workspace polish [lo-nyb5]', () => {
  test('the workspace name renders as a mono nameplate', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByTestId('issue-form')).toBeVisible({ timeout: 20000 });
    const name = page.getByTestId('workspace-name');
    await expect(name).toBeVisible();
    await expect(name).toHaveClass(/font-mono/);
    // IBM Plex Mono is the resolved family
    const family = await name.evaluate((el) => getComputedStyle(el).fontFamily);
    expect(family.toLowerCase()).toContain('plex mono');
  });

  test('acceptance-criteria rows are label-on-top with a full-width input', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByTestId('issue-form')).toBeVisible({ timeout: 20000 });

    // ensure the CODE criterion is enabled so its row renders
    const codeToggle = page.getByTestId('ac-toggle-code');
    if ((await codeToggle.getAttribute('aria-pressed')) !== 'true') await codeToggle.click();

    const row = page.getByTestId('ac-row-code');
    await expect(row).toBeVisible();
    // label-on-top = the row stacks its children in a column
    const dir = await row.evaluate((el) => getComputedStyle(el).flexDirection);
    expect(dir).toBe('column');
    // the label sits above, and the input spans the row's full width
    await expect(row).toContainText('CODE PASS');
    const input = page.getByTestId('ac-input-code');
    await expect(input).toBeVisible();
    const [rowW, inputW] = await Promise.all([
      row.evaluate((el) => el.getBoundingClientRect().width),
      input.evaluate((el) => el.getBoundingClientRect().width),
    ]);
    expect(inputW).toBeGreaterThan(rowW * 0.9); // full-width, not squeezed beside a label
  });
});
