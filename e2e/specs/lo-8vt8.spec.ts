import { test, expect } from '../fixtures';
import { resetShellStorage } from '../helpers/reset-shell-storage';

/**
 * lo-8vt8 — "Template vs Type dropdown menu".
 *
 * Original bug (snapshot): the Create Bead form had BOTH a redundant Template
 * dropdown and a Type dropdown, and switching the template wiped everything the
 * user had typed into the fields ("This is my second time typing all of this").
 *
 * Resolution shipped: templates were killed (commit c602f10) in favour of a
 * single Type selector (TypeIconGrid) that drives type-specific dynamic fields,
 * and switching type now MIGRATES the entered content instead of wiping it
 * (migrateTypeFields in typeFields.ts). This spec codifies both halves so the
 * regression can't silently come back.
 */
test.describe('Single Type selector, no template, content survives switch [lo-8vt8]', () => {
  test.beforeEach(async ({ page }) => {
    await resetShellStorage(page);
    await page.goto('/');
    await expect(page.getByTestId('issue-form')).toBeVisible({ timeout: 20000 });
  });

  test('there is one Type selector and no separate Template dropdown', async ({ page }) => {
    // Exactly one Type icon grid drives the form.
    await expect(page.getByTestId('issue-type-group')).toHaveCount(1);
    await expect(page.getByTestId('type-selected-label')).toContainText('Type:');

    // No element identifies itself as a template control anywhere in the form.
    await expect(page.locator('[data-testid*="template" i]')).toHaveCount(0);

    // The only <select> in the form area is NOT a template chooser — guards
    // against a legacy template <select> being reintroduced.
    const form = page.getByTestId('issue-form');
    await expect(form.locator('select')).toHaveCount(0);
  });

  test('switching type preserves entered field content (no wipe)', async ({ page }) => {
    // Bug is the default type — fill its dynamic fields.
    await page.getByTestId('type-field-steps').fill('Repro: paste screenshot twice');
    await page.getByTestId('type-field-actual').fill('It crashes');

    // Switch Bug -> Task.
    await page.getByTestId('type-task').click();
    await expect(page.getByTestId('type-selected-label')).toContainText('Task');

    // The previously entered content is carried into the Task description as
    // markdown sections, NOT discarded.
    const description = page.getByTestId('type-field-description');
    await expect(description).toHaveValue(/Repro: paste screenshot twice/);
    await expect(description).toHaveValue(/It crashes/);

    // And switching back to Bug round-trips the sections back into their fields.
    await page.getByTestId('type-bug').click();
    await expect(page.getByTestId('type-field-steps')).toHaveValue(/paste screenshot twice/);
    await expect(page.getByTestId('type-field-actual')).toHaveValue(/It crashes/);
  });
});
