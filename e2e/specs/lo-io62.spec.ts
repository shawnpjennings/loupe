import { test, expect } from '../fixtures';
import { readFileSync } from 'node:fs';
import { execFile } from 'node:child_process';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { altWsPath, setupAltWorkspace, teardownAltWorkspace } from '../helpers/alt-workspace';
import { ensureLoupeWorkspace } from '../helpers/ensure-loupe-workspace';
import { pasteColoredImage } from '../helpers/paste-image';
import { resetShellStorage } from '../helpers/reset-shell-storage';

/**
 * lo-io62 (stranger test, finding 9) — after pasting and annotating, the Detail form's
 * Screenshots field showed only "+ UPLOAD SCREENSHOT", and the README's loop had a
 * "save to form" step with no control behind it. lo-sacp (7540463) added the form's
 * "attached when you create the bead" line, and the README now describes the loop as
 * it is. This pins both: the form says the canvas image is pending before Create, the
 * created bead has it, and the README has no "save to form" step.
 */
const execFileAsync = promisify(execFile);
const API = `http://127.0.0.1:${Number(process.env.PORT || 3013)}`;
const README = readFileSync(join(__dirname, '..', '..', 'README.md'), 'utf-8');

test.describe('The form shows the pending canvas screenshot before Create [lo-io62]', () => {
  test.describe.configure({ timeout: 180_000 });

  test.beforeAll(async () => {
    test.setTimeout(180_000);
    await setupAltWorkspace();
  });

  test.afterAll(async () => {
    await ensureLoupeWorkspace().catch(() => undefined);
    await teardownAltWorkspace();
  });

  test('README describes paste → annotate → title → Ctrl+Enter, with no "save to form" step', () => {
    expect(README.toLowerCase()).not.toContain('save to form');
    expect(README).toContain('annotate it → type a title → `Ctrl+Enter`');
  });

  test('paste + annotate: the form says the image will be attached; Ctrl+Enter creates the bead with it', async ({
    page,
  }) => {
    const sw = await fetch(`${API}/api/workspace/switch`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path: altWsPath() }),
      signal: AbortSignal.timeout(90_000),
    });
    expect(sw.status).toBe(200);

    await resetShellStorage(page);
    await page.goto('/');
    await expect(page.getByTestId('issue-form')).toBeVisible({ timeout: 20_000 });
    await expect(page.getByTestId('pending-canvas-screenshot')).toHaveCount(0);

    await pasteColoredImage(page, '#3366cc');
    await page.getByTestId('tool-rect').click();
    const box = await page.locator('[data-testid="capture-canvas"] .konvajs-content').boundingBox();
    if (!box) throw new Error('stage not visible');
    await page.mouse.move(box.x + box.width / 2 - 15, box.y + box.height / 2 - 10);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2 + 15, box.y + box.height / 2 + 10, { steps: 4 });
    await page.mouse.up();

    const pending = page.getByTestId('pending-canvas-screenshot');
    await expect(pending).toBeVisible();
    await expect(pending).toContainText('attached when you create the bead');

    await page.getByTestId('issue-title').fill('io62 pending screenshot');
    await page.getByTestId('issue-title').press('ControlOrMeta+Enter');
    await expect(page.getByTestId('bead-created')).toBeVisible({ timeout: 30_000 });
    const id = (await page.getByTestId('created-bead-id').textContent())?.trim() ?? '';
    expect(id).toMatch(/^e2ealt-/);

    const { stdout } = await execFileAsync('bd', ['show', id, '--json'], {
      cwd: altWsPath(),
      timeout: 60_000,
    });
    const parsed = JSON.parse(stdout) as unknown;
    const bead = (Array.isArray(parsed) ? parsed[0] : parsed) as {
      description?: string;
      labels?: string[];
    };
    expect(bead.description ?? '').toMatch(/!\[[^\]]*\]\(docs\/ticket_images\/bead-[^)]+\.png\)/);
    expect(bead.labels ?? []).toContain('has-screenshot');
  });
});
