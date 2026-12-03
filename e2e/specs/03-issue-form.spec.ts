import { test, expect } from '../fixtures';
import { resetShellStorage } from '../helpers/reset-shell-storage';

test.describe('Issue Form', () => {
  test.beforeEach(async ({ page }) => {
    await resetShellStorage(page);
    await page.goto('/');
  });

  test('renders the simplified form', async ({ page }) => {
    const form = page.getByTestId('issue-form');
    await expect(form).toBeVisible();

    // The 4 type buttons render
    await expect(page.getByTestId('type-bug')).toBeVisible();
    await expect(page.getByTestId('type-task')).toBeVisible();
    await expect(page.getByTestId('type-feature')).toBeVisible();
    await expect(page.getByTestId('type-epic')).toBeVisible();

    // Bug is selected by default
    await expect(page.getByTestId('type-bug')).toHaveAttribute('aria-pressed', 'true');

    // Bug type shows dynamic fields (steps / actual / expected)
    await expect(page.getByTestId('dynamic-type-fields')).toBeVisible();
    await expect(page.getByTestId('type-field-steps')).toBeVisible();
    await expect(page.getByTestId('type-field-actual')).toBeVisible();
    await expect(page.getByTestId('type-field-expected')).toBeVisible();
  });

  test('AC builder defaults to CODE + BROWSER enabled with PASS detail (lo-0us5)', async ({
    page,
  }) => {
    await page.getByTestId('type-feature').click();
    // Structured AC builder (lo-9skm): CODE + BROWSER toggles on by default,
    // serializing to "- [ ] CODE PASS — …" / "- [ ] BROWSER PASS — …".
    await expect(page.getByTestId('ac-toggle-code')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('ac-toggle-browser')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('ac-input-code')).toHaveValue('agent must test using code');
    await expect(page.getByTestId('ac-input-browser')).toHaveValue('agent must test using browser');
  });

  test('switching types swaps dynamic fields', async ({ page }) => {
    await expect(page.getByTestId('type-field-steps')).toBeVisible();
    await page.getByTestId('type-task').click();
    await expect(page.getByTestId('type-field-checklist')).toBeVisible();
    await expect(page.getByTestId('type-field-steps')).not.toBeVisible();
  });

  test('switching types preserves entered field text', async ({ page }) => {
    const steps = page.getByTestId('type-field-steps');
    await steps.fill('Repro: click save twice');
    await page.getByTestId('type-task').click();
    const description = page.getByTestId('type-field-description');
    await expect(description).toHaveValue(/click save twice/);
  });

  test('active type button uses inverted fill', async ({ page }) => {
    const bug = page.getByTestId('type-bug');
    await expect(bug).toHaveClass(/bg-shell-fg/);
    await expect(bug).toHaveClass(/text-shell-inv/);
  });

  test('switching types swaps aria-pressed state', async ({ page }) => {
    const bug = page.getByTestId('type-bug');
    const task = page.getByTestId('type-task');

    await expect(bug).toHaveAttribute('aria-pressed', 'true');
    await expect(task).toHaveAttribute('aria-pressed', 'false');

    await task.click();
    await expect(task).toHaveAttribute('aria-pressed', 'true');
    await expect(bug).toHaveAttribute('aria-pressed', 'false');
  });

  test('title input has character count', async ({ page }) => {
    const titleInput = page.getByTestId('issue-title');
    await expect(titleInput).toBeVisible();

    await titleInput.fill('Test bug title');
    const count = page.getByTestId('title-count');
    await expect(count).toContainText('14/120');
  });

  test('priority selector highlights selected pill', async ({ page }) => {
    const p2 = page.getByTestId('priority-p2');
    await expect(p2).toHaveClass(/font-medium/);

    const p0 = page.getByTestId('priority-p0');
    await p0.click();
    await expect(p0).toHaveClass(/font-medium/);
    await expect(p2).not.toHaveClass(/font-medium/);
  });

  test('labels can be added and removed', async ({ page }) => {
    const labelInput = page.getByTestId('label-input');
    await expect(labelInput).toBeVisible();

    await labelInput.fill('ui');
    await labelInput.press('Enter');
    await expect(page.getByTestId('label-chip-ui')).toBeVisible();

    await labelInput.fill('mobile');
    await labelInput.press('Enter');
    await expect(page.getByTestId('label-chip-mobile')).toBeVisible();

    await page.getByTestId('remove-label-ui').click();
    await expect(page.getByTestId('label-chip-ui')).not.toBeVisible();
    await expect(page.getByTestId('label-chip-mobile')).toBeVisible();
  });

  test('submit with empty title shows validation error', async ({ page }) => {
    const form = page.getByTestId('issue-form');
    await form.evaluate((el) => el.scrollTo(0, el.scrollHeight));

    const submitBtn = page.getByTestId('create-bead');
    await expect(submitBtn).toBeVisible();
    await submitBtn.click();

    await expect(page.getByTestId('title-error')).toBeVisible();
    await expect(page.getByTestId('title-error')).toContainText('Title is required');
  });

  test('only title is required', async ({ page }) => {
    await page.getByTestId('issue-title').fill('Test bug with only title');
    await expect(page.getByTestId('title-error')).not.toBeVisible();
  });
});
