import { test, expect } from '../fixtures';
import { join } from 'node:path';
import { pasteImageFromFile } from '../helpers/paste-image';
import { drawOnKonvaStage } from '../helpers/draw-on-canvas';

const FIXTURE = join(__dirname, '..', 'fixtures', 'test-screenshot.png');

test.describe('Annotation persistence across view switches', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
  });

  test('annotations survive switching to kanban and back', async ({ page }) => {
    // 1. Paste image
    await pasteImageFromFile(page, FIXTURE);
    await expect(page.getByTestId('capture-canvas')).toBeVisible();

    // 2. Draw a rectangle annotation
    await page.getByTestId('tool-rect').click();
    // Use fractional Konva-stage coords — the canvas panel is narrower than the
    // viewport in the 4-panel shell, so absolute pixel offsets miss the stage.
    await drawOnKonvaStage(page, { x: 0.2, y: 0.2 }, { x: 0.55, y: 0.55 });

    // Verify annotation was created (undo button enabled)
    const undoBtn = page.getByTestId('undo');
    await expect(undoBtn).not.toBeDisabled({ timeout: 2000 });

    // 3. Navigate to kanban view
    await page.getByTestId('nav-kanban').click();
    await expect(page).toHaveURL(/\/kanban/);

    // 4. Navigate back to capture view
    await page.getByTestId('nav-capture').click();
    await expect(page).toHaveURL(/\/$/);

    // 5. Assert canvas is still visible with annotation preserved
    await expect(page.getByTestId('capture-canvas')).toBeVisible();

    // Undo button should still be enabled — annotation survived the round trip
    await expect(undoBtn).not.toBeDisabled({ timeout: 2000 });
  });

  test('annotations survive command palette navigation to kanban and back', async ({ page }) => {
    // Paste and annotate
    await pasteImageFromFile(page, FIXTURE);
    await expect(page.getByTestId('capture-canvas')).toBeVisible();

    await page.getByTestId('tool-rect').click();
    await drawOnKonvaStage(page, { x: 0.2, y: 0.2 }, { x: 0.55, y: 0.55 });

    await expect(page.getByTestId('undo')).not.toBeDisabled({ timeout: 2000 });

    // Navigate to kanban via command palette (Ctrl+K no longer toggles views)
    await page.keyboard.press('Control+k');
    await page.getByTestId('command-palette-item-go-to-board').click();
    await expect(page).toHaveURL(/\/kanban/);

    // Return to capture via command palette
    await page.keyboard.press('Control+k');
    await page.getByTestId('command-palette-item-go-to-capture').click();
    await expect(page).toHaveURL(/\/$/, { timeout: 5000 });

    // Canvas and annotation still present
    await expect(page.getByTestId('capture-canvas')).toBeVisible();
    await expect(page.getByTestId('undo')).not.toBeDisabled({ timeout: 2000 });
  });
});
