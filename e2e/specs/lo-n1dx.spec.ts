import { test, expect } from '../fixtures';

/**
 * lo-n1dx — the TYPE icon buttons only had a one-word native title. They now
 * show a styled hover/focus tooltip (portaled, so it escapes the sidebar
 * overflow) describing when to use each bead type.
 */
test.describe('Type buttons: hover descriptions [lo-n1dx]', () => {
  test('hovering a type button shows its description tooltip; leaving hides it', async ({
    page,
  }) => {
    await page.goto('/');
    // The create form's type grid is on the Detail panel by default.
    const epicBtn = page.getByTestId('type-epic');
    await expect(epicBtn).toBeVisible({ timeout: 20000 });

    await epicBtn.hover();
    const tooltip = page.getByTestId('type-tooltip-epic');
    await expect(tooltip).toBeVisible();
    await expect(tooltip).toContainText('Epic');
    await expect(tooltip).toContainText(/parent bead that groups child beads/i);

    // Move away → tooltip dismissed.
    await page.getByTestId('type-bug').hover();
    await expect(page.getByTestId('type-tooltip-epic')).toHaveCount(0);
    await expect(page.getByTestId('type-tooltip-bug')).toBeVisible();
    await expect(page.getByTestId('type-tooltip-bug')).toContainText(/broken or behaves wrong/i);

    await page.mouse.move(10, 10);
    await expect(page.getByTestId('type-tooltip-bug')).toHaveCount(0);
  });

  test('every type button has a tooltip with a non-empty description', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByTestId('type-bug')).toBeVisible({ timeout: 20000 });

    for (const t of ['bug', 'task', 'feature', 'epic', 'chore', 'decision']) {
      await page.getByTestId(`type-${t}`).hover();
      const tooltip = page.getByTestId(`type-tooltip-${t}`);
      await expect(tooltip).toBeVisible();
      const text = (await tooltip.textContent()) ?? '';
      // Title line + a real sentence, not just the type name.
      expect(text.length).toBeGreaterThan(20);
      await page.mouse.move(10, 10);
    }
  });
});
