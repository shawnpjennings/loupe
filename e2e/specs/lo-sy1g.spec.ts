import { test, expect } from '../fixtures';

/**
 * lo-sy1g — lo-bt7k restyled only the Detail/edit panel; the New Bead (create)
 * form kept full-width stacked buttons. Its Create Bead / Cancel actions now sit
 * in a 2-column grid to match the Detail panel.
 */
test.describe('New Bead form action grid [lo-sy1g]', () => {
  test('Create Bead / Cancel render in a 2-column grid', async ({ page }) => {
    await page.goto('/');
    const create = page.getByTestId('create-bead');
    await expect(create).toBeVisible({ timeout: 20000 });
    await expect(page.getByTestId('cancel-bead')).toBeVisible();

    const grid = await create.evaluate((el) => {
      const cs = getComputedStyle(el.parentElement as HTMLElement);
      return { display: cs.display, cols: cs.gridTemplateColumns.split(' ').length };
    });
    expect(grid.display).toBe('grid');
    expect(grid.cols).toBe(2);
  });
});
