import type { Page } from '@playwright/test';
import { test, expect } from '../fixtures';
import { join } from 'node:path';
import { existsSync, readdirSync, readFileSync, unlinkSync } from 'node:fs';
import { pasteColoredImage } from '../helpers/paste-image';
import { resetShellStorage } from '../helpers/reset-shell-storage';
import { bdShowJson, bdDeleteTestBead, bdDeleteByExactTitles } from '../helpers/bd-helpers';
import { TEST_WORKSPACE } from '../helpers/test-workspace';

/**
 * lo-8az5 — annotating a slot after an explicit Save used to be lost: the slot
 * stayed flagged `saved`, so Create attached the version as of the Save.
 * Shawn's call (2026-10-04): REPLACE on re-save — one slot = one attached image,
 * final state. Drawing after a save marks the slot unsaved; the next save
 * (Ctrl+S or Create) re-flattens it, swaps its chip to the new file and deletes
 * the superseded PNG.
 */
// The suite's own workspace, never the repo's .beads (lo-od5g).
const WORKSPACE_ROOT = TEST_WORKSPACE;
const SCREENSHOT_DIR = join(WORKSPACE_ROOT, 'docs', 'ticket_images');

const createdBeadIds: string[] = [];
const createdTitles: string[] = [];
/** Files that appeared during the run — deleted by exact name, never by glob (lo-so96). */
let beforeFiles: string[] = [];

function listScreenshots(): string[] {
  return existsSync(SCREENSHOT_DIR) ? readdirSync(SCREENSHOT_DIR).sort() : [];
}

function newFilesSince(before: string[]): string[] {
  return listScreenshots().filter((f) => !before.includes(f));
}

/** Draw a red (default color) rectangle in the middle of the active slot. */
async function drawRedRect(page: Page): Promise<void> {
  await page.getByTestId('tool-rect').click();
  const box = await page.locator('[data-testid="capture-canvas"] .konvajs-content').boundingBox();
  if (!box) throw new Error('stage not visible');
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  await page.mouse.move(cx - 30, cy - 20);
  await page.mouse.down();
  await page.mouse.move(cx + 30, cy + 20, { steps: 5 });
  await page.mouse.up();
  await expect.poll(() => redRectsOnStage(page)).toBe(1);
  // The rect is on the Konva stage a render or two before the app records it on
  // the slot (canvas effect → parent state). Let that settle before a shortcut,
  // as a person's reaction time always does.
  await page.evaluate(
    () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(null)))),
  );
}

function redRectsOnStage(page: Page): Promise<number> {
  return page.evaluate(
    () =>
      (
        window as unknown as {
          Konva: { stages: { find: (s: string) => { stroke: () => string }[] }[] };
        }
      ).Konva.stages[0]
        .find('Rect')
        .filter((r) => r.stroke() === '#ef4444').length,
  );
}

/** Count annotation-red pixels in a saved PNG by decoding it in the browser. */
async function redPixelCount(page: Page, file: string): Promise<number> {
  const b64 = readFileSync(join(SCREENSHOT_DIR, file)).toString('base64');
  return page.evaluate(async (data) => {
    const img = new Image();
    img.src = `data:image/png;base64,${data}`;
    await img.decode();
    const cv = document.createElement('canvas');
    cv.width = img.width;
    cv.height = img.height;
    const ctx = cv.getContext('2d')!;
    ctx.drawImage(img, 0, 0);
    const px = ctx.getImageData(0, 0, cv.width, cv.height).data;
    let n = 0;
    for (let i = 0; i < px.length; i += 4) {
      if (px[i] > 200 && px[i + 1] < 100 && px[i + 2] < 100 && px[i + 3] > 200) n++;
    }
    return n;
  }, b64);
}

/** Paste a green (no red) image and Ctrl+S it; returns the one file it wrote. */
async function pasteAndSave(page: Page, before: string[]): Promise<string> {
  await pasteColoredImage(page, '#00ff00');
  await page.keyboard.press('Control+s');
  await expect(page.getByTestId('screenshot-chip-0')).toBeVisible({ timeout: 15000 });
  await expect.poll(() => newFilesSince(before).length).toBe(1);
  const [first] = newFilesSince(before);
  expect(await redPixelCount(page, first)).toBe(0);
  return first;
}

async function createAndReadLinks(page: Page, title: string): Promise<string[]> {
  createdTitles.push(title);
  await page.getByTestId('issue-title').fill(title);
  const form = page.getByTestId('issue-form');
  await form.evaluate((el) => el.scrollTo(0, el.scrollHeight));
  await page.getByTestId('create-bead').click();
  await expect(page.getByTestId('bead-created')).toBeVisible({ timeout: 30000 });
  const beadId = (await page.getByTestId('created-bead-id').textContent())?.trim() || '';
  expect(beadId).toMatch(/^lo-\w+$/);
  createdBeadIds.push(beadId);
  const bead = await bdShowJson(beadId, WORKSPACE_ROOT);
  const desc = String(bead.description ?? '');
  return [...desc.matchAll(/docs\/ticket_images\/(bead-[^)\s]+\.png)/g)].map((m) => m[1]);
}

test.describe('Re-saving an annotated slot replaces its earlier image [lo-8az5]', () => {
  test.beforeAll(() => {
    beforeFiles = listScreenshots();
  });

  test.afterAll(async () => {
    for (const id of createdBeadIds) {
      await bdDeleteTestBead(id, WORKSPACE_ROOT);
    }
    await bdDeleteByExactTitles(createdTitles, WORKSPACE_ROOT);
    for (const name of newFilesSince(beforeFiles)) {
      try {
        unlinkSync(join(SCREENSHOT_DIR, name));
      } catch {
        /* best effort */
      }
    }
  });

  test('paste → Ctrl+S → annotate → Create attaches ONE image with the later annotation', async ({
    page,
  }) => {
    const before = listScreenshots();
    await resetShellStorage(page);
    await page.goto('/');

    const first = await pasteAndSave(page, before);
    await drawRedRect(page);

    const links = await createAndReadLinks(page, `lo-8az5 replace on create ${Date.now()}`);

    // Exactly one file for the slot: the earlier one was deleted, the new one kept.
    await expect.poll(() => newFilesSince(before)).toHaveLength(1);
    const [final] = newFilesSince(before);
    expect(final).not.toBe(first);
    expect(existsSync(join(SCREENSHOT_DIR, first))).toBe(false);

    // The bead links that one file, and it carries the annotation drawn after the save.
    expect(links).toEqual([final]);
    expect(await redPixelCount(page, final)).toBeGreaterThan(0);
  });

  test('Ctrl+S after more annotation swaps the chip in place — no second chip', async ({
    page,
  }) => {
    const before = listScreenshots();
    await resetShellStorage(page);
    await page.goto('/');

    const first = await pasteAndSave(page, before);
    await drawRedRect(page);
    await page.keyboard.press('Control+s');

    await expect.poll(() => newFilesSince(before).filter((f) => f !== first)).toHaveLength(1);
    await expect.poll(() => existsSync(join(SCREENSHOT_DIR, first))).toBe(false);
    const [second] = newFilesSince(before);
    await expect(page.getByTestId('screenshot-chip-0')).toBeVisible();
    await expect(page.getByTestId('screenshot-chip-1')).toHaveCount(0);
    expect(await redPixelCount(page, second)).toBeGreaterThan(0);

    // Nothing new to save, so Create attaches the swapped file as-is.
    const links = await createAndReadLinks(page, `lo-8az5 chip swap ${Date.now()}`);
    expect(links).toEqual([second]);
    expect(newFilesSince(before)).toEqual([second]);
  });

  test('annotating then undoing back to the saved state does not re-save', async ({ page }) => {
    const before = listScreenshots();
    await resetShellStorage(page);
    await page.goto('/');

    const first = await pasteAndSave(page, before);
    await drawRedRect(page);
    await page.keyboard.press('Control+z');
    await expect.poll(() => redRectsOnStage(page)).toBe(0);

    const links = await createAndReadLinks(page, `lo-8az5 undo no resave ${Date.now()}`);
    expect(links).toEqual([first]);
    expect(newFilesSince(before)).toEqual([first]);
  });
});
