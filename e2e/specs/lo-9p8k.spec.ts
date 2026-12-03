import { test, expect } from '../fixtures';
import type { Page } from '@playwright/test';
import { altWsPath, setupAltWorkspace, teardownAltWorkspace } from '../helpers/alt-workspace';
import { ensureLoupeWorkspace } from '../helpers/ensure-loupe-workspace';
import { pasteColoredImage } from '../helpers/paste-image';
import { resetShellStorage } from '../helpers/reset-shell-storage';

/**
 * lo-9p8k — layout at about 1200x760 (robot-user test). Six items:
 *  1. the default Capture view left the right third of the window empty;
 *  2. List titles were cut to ~8 characters (the parent-epic hint took the room);
 *  3. the editor's STATUS select showed one letter;
 *  4. the canvas tool strip was clipped at both ends;
 *  5. the Delete confirm row's CONFIRM stuck out past the panel;
 *  6. the custom AC box was 3 lines with no heading.
 * 1, 3, 4 and 5 were fixed by lo-ti8j / lo-574e (panels fill the window, the dock
 * wraps); 2 and 6 are fixed here (the title keeps at least 10rem; the custom AC box got a heading
 * and five lines). All six are checked at 1200x760.
 */
const API = `http://127.0.0.1:${Number(process.env.PORT || 3013)}`;

test.use({ viewport: { width: 1200, height: 760 } });

async function create(body: Record<string, unknown>): Promise<string> {
  const r = await fetch(`${API}/api/issues`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ priority: 1, description: 'x', ...body }),
    signal: AbortSignal.timeout(90_000),
  });
  expect(r.status, await r.clone().text()).toBeLessThan(300);
  return String(((await r.json()) as { id: string }).id);
}

async function rect(page: Page, testId: string) {
  const box = await page.getByTestId(testId).first().boundingBox();
  if (!box) throw new Error(`${testId} not laid out`);
  return { left: box.x, right: box.x + box.width, top: box.y, bottom: box.y + box.height };
}

test.describe('Layout at 1200x760 [lo-9p8k]', () => {
  test.describe.configure({ timeout: 180_000 });
  let child = '';
  const childTitle = 'Leadership page shows last year intern photo';

  test.beforeAll(async () => {
    test.setTimeout(180_000);
    await setupAltWorkspace();
    const sw = await fetch(`${API}/api/workspace/switch`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path: altWsPath() }),
      signal: AbortSignal.timeout(90_000),
    });
    expect(sw.status).toBe(200);
    const epic = await create({
      title: 'A fairly long epic title that would crowd the row',
      type: 'epic',
    });
    child = await create({ title: childTitle, type: 'task', parent: epic });
  });

  test.afterAll(async () => {
    await ensureLoupeWorkspace().catch(() => undefined);
    await teardownAltWorkspace();
  });

  test('all six items hold at 1200x760', async ({ page }) => {
    const sw = await fetch(`${API}/api/workspace/switch`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path: altWsPath() }),
      signal: AbortSignal.timeout(90_000),
    });
    expect(sw.status).toBe(200);
    await resetShellStorage(page);
    await page.goto('/');
    const row = page.getByTestId(`issue-${child}`);
    await expect(row).toBeVisible({ timeout: 20_000 });

    // 1. The panels reach the right side of the window.
    const canvasPanel = await rect(page, 'canvas-panel');
    expect(canvasPanel.right).toBeGreaterThan(1200 * 0.95);

    // 2. A child bead's title keeps most of the row; the parent hint gives way first.
    const titleWidth =
      (await page.getByTestId(`bead-row-title-${child}`).boundingBox())?.width ?? 0;
    const hintWidth = (await page.getByTestId(`parent-hint-${child}`).boundingBox())?.width ?? 0;
    expect(titleWidth).toBeGreaterThanOrEqual(150);
    expect(hintWidth).toBeLessThan(titleWidth);

    // 4. With an image on the canvas, the whole tool strip is inside the panel.
    await pasteColoredImage(page, '#336699');
    for (const t of ['tool-select', 'tool-eraser']) {
      const r = await rect(page, t);
      expect(r.left, t).toBeGreaterThanOrEqual(canvasPanel.left);
      expect(r.right, t).toBeLessThanOrEqual(canvasPanel.right);
    }

    // 3. STATUS shows its whole value.
    await row.click();
    await expect(page.getByTestId('bead-editor-title')).toHaveValue(childTitle, {
      timeout: 15_000,
    });
    await expect(page.getByTestId('bead-editor-title')).toBeEnabled();
    const status = page.getByTestId('bead-editor-status');
    await expect(status).toHaveValue('open');
    const fits = await status.evaluate((el) => el.scrollWidth <= el.clientWidth + 1);
    expect(fits).toBe(true);
    expect((await status.boundingBox())?.width ?? 0).toBeGreaterThan(60);

    // 6. The custom AC box has a heading and room for five lines.
    await page.getByTestId('bead-editor').getByTestId('ac-toggle-custom').click();
    await expect(page.getByTestId('ac-custom-field')).toContainText('Custom criteria');
    await expect(page.getByTestId('ac-input-custom')).toHaveAttribute('rows', '5');

    // 5. The Delete confirm row stays inside the editor.
    await page.getByTestId('bead-editor-delete').scrollIntoViewIfNeeded();
    await page.getByTestId('bead-editor-delete').click();
    const editor = await rect(page, 'bead-editor');
    const confirm = await rect(page, 'bead-editor-delete-confirm-btn');
    expect(confirm.left).toBeGreaterThanOrEqual(editor.left);
    expect(confirm.right).toBeLessThanOrEqual(editor.right);
    await page.screenshot({ path: test.info().outputPath('lo-9p8k-1200x760.png') });
  });
});
