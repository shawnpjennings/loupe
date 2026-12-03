import { test, expect } from '../fixtures';
import { join } from 'node:path';
import { pasteImageFromFile } from '../helpers/paste-image';
import { drawOnKonvaStage } from '../helpers/draw-on-canvas';
import { resetShellStorage } from '../helpers/reset-shell-storage';

const FIXTURE = join(__dirname, '..', 'fixtures', 'test-screenshot.png');

test.describe('Paste and Annotate', () => {
  test.beforeEach(async ({ page }) => {
    await resetShellStorage(page);
    await page.goto('/');
  });

  test('shows empty state with paste hint when no image', async ({ page }) => {
    const emptyState = page.getByTestId('empty-state');
    await expect(emptyState).toBeVisible();
    await expect(page.getByText(/Cmd\+V or Ctrl\+V to paste/)).toBeVisible();
  });

  test('renders canvas after pasting image', async ({ page }) => {
    // Paste test image
    await pasteImageFromFile(page, FIXTURE);

    // Empty state should disappear
    await expect(page.getByTestId('empty-state')).not.toBeVisible();

    // Canvas should appear
    const canvas = page.getByTestId('capture-canvas');
    await expect(canvas).toBeVisible();

    // Toolbar should be visible
    const toolbar = page.getByTestId('toolbar');
    await expect(toolbar).toBeVisible();
  });

  test('can draw a rectangle on the canvas', async ({ page }) => {
    await pasteImageFromFile(page, FIXTURE);
    await expect(page.getByTestId('capture-canvas')).toBeVisible();

    await page.getByTestId('tool-rect').click();
    await drawOnKonvaStage(page, { x: 0.4, y: 0.2 }, { x: 0.65, y: 0.55 });

    // Verify rect was created — undo button should become enabled
    const undoBtn = page.getByTestId('undo');
    await expect(undoBtn).not.toBeDisabled({ timeout: 2000 });
  });

  test('can draw an arrow on the canvas', async ({ page }) => {
    await pasteImageFromFile(page, FIXTURE);
    await expect(page.getByTestId('capture-canvas')).toBeVisible();

    await page.getByTestId('tool-arrow').click();
    await drawOnKonvaStage(page, { x: 0.4, y: 0.25 }, { x: 0.7, y: 0.5 });

    // Undo should now be enabled
    const undoBtn = page.getByTestId('undo');
    await expect(undoBtn).not.toBeDisabled();
  });

  test('undo removes last annotation, redo restores it', async ({ page }) => {
    await pasteImageFromFile(page, FIXTURE);
    await expect(page.getByTestId('capture-canvas')).toBeVisible();

    await page.getByTestId('tool-rect').click();
    await drawOnKonvaStage(page, { x: 0.4, y: 0.25 }, { x: 0.7, y: 0.55 });

    const undoBtn = page.getByTestId('undo');
    await expect(undoBtn).not.toBeDisabled();

    await undoBtn.click();

    // Undo should now be disabled (no annotations)
    await expect(undoBtn).toBeDisabled();

    // Redo should be enabled
    const redoBtn = page.getByTestId('redo');
    await expect(redoBtn).not.toBeDisabled();

    // Click redo
    await redoBtn.click();

    // Undo should be re-enabled
    await expect(undoBtn).not.toBeDisabled();
  });

  test('Cmd+Z keyboard shortcut undoes annotation', async ({ page }) => {
    await pasteImageFromFile(page, FIXTURE);
    await expect(page.getByTestId('capture-canvas')).toBeVisible();

    await page.getByTestId('tool-rect').click();
    await drawOnKonvaStage(page, { x: 0.4, y: 0.25 }, { x: 0.7, y: 0.55 });

    await expect(page.getByTestId('undo')).not.toBeDisabled();

    // Press Ctrl+Z
    await page.keyboard.press('Control+z');

    // Undo should be disabled
    await expect(page.getByTestId('undo')).toBeDisabled();
  });
});
