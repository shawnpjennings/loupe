import { test, expect } from '../fixtures';

/**
 * lo-bt7k — the Detail-panel actions were stacked full-width buttons using the
 * "BRAT" jargon. They are now a 2-column grid — [Save|Delete] [Copy|Duplicate]
 * [✓ Select Children|+ New Child] — with SAVE (was "Update Bead") and the
 * BRAT→CHILD rename. Testids stay stable so existing edit/delete specs pass.
 */
test.describe('Detail panel button grid + CHILD terminology [lo-bt7k]', () => {
  test('epic detail shows a 2-col action grid with SAVE and child-action labels', async ({
    page,
  }) => {
    await page.goto('/');
    const sortRow = page.getByTestId('bead-sort');
    await expect(sortRow).toBeVisible({ timeout: 20000 });

    // find an epic and open it in the detail editor
    await sortRow.getByText('EPIC', { exact: true }).click();
    const epicHeader = page.locator('[data-testid^="epic-header-"]').first();
    await expect(epicHeader).toBeVisible({ timeout: 10000 });
    const tid = await epicHeader.getAttribute('data-testid');
    const epicId = (tid || '').replace('epic-header-', '');
    await page.evaluate(
      (id) => window.dispatchEvent(new CustomEvent('loupe:select-bead', { detail: { id } })),
      epicId,
    );

    const save = page.getByTestId('bead-editor-save');
    await expect(save).toBeVisible({ timeout: 10000 });

    // SAVE (not "Update Bead")
    await expect(save).toHaveText(/^save$/i);

    // the four primary actions live in a 2-column grid
    const gridInfo = await save.evaluate((el) => {
      const cs = getComputedStyle(el.parentElement as HTMLElement);
      return { display: cs.display, cols: cs.gridTemplateColumns.split(' ').length };
    });
    expect(gridInfo.display).toBe('grid');
    expect(gridInfo.cols).toBe(2);

    await expect(page.getByTestId('bead-editor-copy-agent-context')).toBeVisible();
    await expect(page.getByTestId('bead-editor-duplicate')).toBeVisible();

    // BRAT → CHILD terminology (testids unchanged for back-compat)
    await expect(page.getByTestId('brat-actions')).toBeVisible();
    await expect(page.getByTestId('select-brats')).toHaveText(/select children/i);
    await expect(page.getByTestId('create-brat')).toHaveText(/new child/i);
  });

  test('delete still uses an inline confirm before removing', async ({ page }) => {
    await page.goto('/');
    const sortRow = page.getByTestId('bead-sort');
    await expect(sortRow).toBeVisible({ timeout: 20000 });

    // open a bead deterministically (an accordion row may not be ready to click)
    await sortRow.getByText('EPIC', { exact: true }).click();
    const epicHeader = page.locator('[data-testid^="epic-header-"]').first();
    await expect(epicHeader).toBeVisible({ timeout: 10000 });
    const epicId = ((await epicHeader.getAttribute('data-testid')) || '').replace(
      'epic-header-',
      '',
    );
    await page.evaluate(
      (id) => window.dispatchEvent(new CustomEvent('loupe:select-bead', { detail: { id } })),
      epicId,
    );

    const del = page.getByTestId('bead-editor-delete');
    await expect(del).toBeVisible({ timeout: 10000 });

    await del.click();
    await expect(page.getByTestId('bead-editor-delete-confirm')).toBeVisible();
    await expect(page.getByTestId('bead-editor-delete-confirm-btn')).toBeVisible();

    // cancel — nothing is deleted
    await page.getByTestId('bead-editor-delete-confirm').getByText('Cancel').click();
    await expect(page.getByTestId('bead-editor-delete-confirm')).toHaveCount(0);
  });
});
