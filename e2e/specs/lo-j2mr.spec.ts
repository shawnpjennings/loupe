import { test, expect } from '../fixtures';

/**
 * lo-j2mr — "add ability to drag the corner of the text field to make it larger."
 * Verified stale: the multi-line form fields (DynamicTypeFields, shared by the
 * create form and the edit form) use formTextareaClass, which sets `resize-y`,
 * so the textareas already render a resize grip and are user-resizable. The
 * non-resizable holdouts (formInputMonoResizeClass, EditBead.tsx) are dead code.
 *
 * This spec guards the resize affordance via computed style.
 */
test.describe('lo-j2mr — multi-line form fields are user-resizable', () => {
  test('type-field textareas expose a vertical resize grip', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByTestId('dynamic-type-fields')).toBeVisible({ timeout: 15000 });

    const textareas = page.locator('[data-testid="dynamic-type-fields"] textarea');
    const count = await textareas.count();
    expect(count).toBeGreaterThan(0);

    // Every multi-line type field must be resizable (resize !== 'none').
    for (let i = 0; i < count; i++) {
      const resize = await textareas.nth(i).evaluate((el) => getComputedStyle(el).resize);
      expect(resize).toBe('vertical');
    }
  });
});
