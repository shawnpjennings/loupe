import type { Page } from '@playwright/test';
import { test, expect } from '../fixtures';
import { join } from 'node:path';
import { existsSync, readdirSync, readFileSync, unlinkSync } from 'node:fs';
import { pasteColoredImage } from '../helpers/paste-image';
import { resetShellStorage } from '../helpers/reset-shell-storage';
import { bdShowJson, bdDeleteTestBead, bdDeleteByExactTitles } from '../helpers/bd-helpers';
import { TEST_WORKSPACE } from '../helpers/test-workspace';

/**
 * lo-eg78 — Create flattened only the ACTIVE canvas slot (the one mounted on
 * the Konva stage); every other unsaved slot was silently dropped. Create now
 * saves every unsaved slot in order, rendering inactive ones offscreen WITH
 * their annotations, and still never re-saves a slot that was already saved
 * (lo-2nxe).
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
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          (
            window as unknown as {
              Konva: { stages: { find: (s: string) => { stroke: () => string }[] }[] };
            }
          ).Konva.stages[0]
            .find('Rect')
            .filter((r) => r.stroke() === '#ef4444').length,
      ),
    )
    .toBe(1);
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

test.describe('Every unsaved canvas slot is saved on Create [lo-eg78]', () => {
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

  test('three unsaved slots → three files, all attached, inactive slot keeps its annotation', async ({
    page,
  }) => {
    const before = listScreenshots();
    await resetShellStorage(page);
    await page.goto('/');

    // Slot 1 (grey) gets a red rectangle, then becomes inactive.
    await pasteColoredImage(page, '#888888');
    await drawRedRect(page);
    await pasteColoredImage(page, '#00aa00'); // slot 2, inactive at create
    await pasteColoredImage(page, '#0000ff'); // slot 3, active at create

    const links = await createAndReadLinks(page, `lo-eg78 three slots ${Date.now()}`);

    const added = newFilesSince(before);
    expect(added).toHaveLength(3);
    expect(links).toHaveLength(3);
    expect([...links].sort()).toEqual([...added].sort());

    // Slot order is preserved: the first link is the annotated grey slot,
    // rendered offscreen WITH its rectangle. The others carry no red.
    expect(await redPixelCount(page, links[0])).toBeGreaterThan(100);
    expect(await redPixelCount(page, links[1])).toBe(0);
    expect(await redPixelCount(page, links[2])).toBe(0);
  });

  test('an already-saved inactive slot is not saved again alongside unsaved ones', async ({
    page,
  }) => {
    const before = listScreenshots();
    await resetShellStorage(page);
    await page.goto('/');

    // Slot 1 saved explicitly, then two more unsaved slots.
    await pasteColoredImage(page, '#ff00ff');
    await page.keyboard.press('Control+s');
    await expect(page.getByTestId('screenshot-chip-0')).toBeVisible({ timeout: 15000 });
    await pasteColoredImage(page, '#00aa00');
    await pasteColoredImage(page, '#0000ff');

    const links = await createAndReadLinks(page, `lo-eg78 mixed saved ${Date.now()}`);

    const added = newFilesSince(before);
    expect(added).toHaveLength(3);
    expect(new Set(links).size).toBe(3);
    expect([...links].sort()).toEqual([...added].sort());
  });
});
