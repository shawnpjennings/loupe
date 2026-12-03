import { test, expect } from '../fixtures';

test.describe('Bead hover popout description [lo-cxo]', () => {
  test('hovering a bead in the sidebar shows popout with description', async ({ page }) => {
    await page.goto('/');

    // Wait for sidebar beads to load
    // A demo-seed bead with a description (the suite's workspace, lo-od5g).
    const firstBead = page.getByTestId('issue-lo-int');
    await expect(firstBead).toBeVisible({ timeout: 10000 });

    // Hover over the bead
    await firstBead.hover();

    // Popout should appear after delay with bead details
    const popout = page.getByTestId('bead-popout-lo-int');
    await expect(popout).toBeVisible({ timeout: 3000 });

    // Should contain some description text
    await expect(popout).toContainText(/./); // any text content

    // Move mouse away — popout should dismiss
    await page.mouse.move(0, 0);
    await expect(popout).not.toBeVisible({ timeout: 2000 });
  });
});
