import type { Page } from '@playwright/test';
import { test, expect } from '../fixtures';
import { basename, join } from 'node:path';
import { readFileSync, unlinkSync } from 'node:fs';
import { resetShellStorage } from '../helpers/reset-shell-storage';
import { LIST_VISIBLE_TIMEOUT } from '../helpers/wait-for-bead';
import { TEST_WORKSPACE } from '../helpers/test-workspace';

/**
 * lo-srtz — Ctrl+S / Create flattened the active slot with stage.toDataURL()
 * over the WHOLE Konva stage, and inactive slots (flattenSlot) through a
 * stage-sized offscreen stage. A wide or tall screenshot is letterboxed on the
 * stage, so the saved PNG carried transparent bands and was saved at stage
 * scale. Both paths now export only the image rect at the image's native size.
 */
// The suite's own workspace, never the repo's .beads (lo-od5g).
const WORKSPACE_ROOT = TEST_WORKSPACE;
const SCREENSHOT_DIR = join(WORKSPACE_ROOT, 'docs', 'ticket_images');

/** Exact file names this spec saved (from the /api/images responses) — never a glob. */
const savedFiles: string[] = [];

const WIDE = { width: 1600, height: 200 };
const TALL = { width: 200, height: 1600 };

/** Record every image the app saves during the test. */
function trackSaves(page: Page): void {
  page.on('response', async (res) => {
    if (res.request().method() !== 'POST' || !res.url().endsWith('/api/images')) return;
    try {
      const body = (await res.json()) as { path?: string };
      if (body.path) savedFiles.push(basename(body.path));
    } catch {
      /* not JSON */
    }
  });
}

/** Paste an opaque blue image of the given size (no red, so annotations are countable). */
async function pasteSizedImage(page: Page, size: { width: number; height: number }) {
  // First paint can take >15s on a loaded backend (lo-4axx); use the suite's page-load budget.
  await page
    .getByTestId('canvas-panel')
    .waitFor({ state: 'visible', timeout: LIST_VISIBLE_TIMEOUT });
  await page.evaluate(({ width, height }) => {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#3366cc';
    ctx.fillRect(0, 0, width, height);
    const base64 = canvas.toDataURL('image/png').split(',')[1];
    window.dispatchEvent(new CustomEvent('loupe:test:paste', { detail: { base64 } }));
  }, size);
  await page.getByTestId('capture-canvas').waitFor({ state: 'visible', timeout: 15_000 });
  await expect
    .poll(() =>
      page.evaluate(() => {
        const K = (
          window as unknown as {
            Konva: {
              stages: {
                findOne: (s: string) => { image: () => HTMLImageElement | undefined } | undefined;
              }[];
            };
          }
        ).Konva;
        const img = K.stages[0]?.findOne('Image')?.image();
        return img ? `${img.width}x${img.height}` : '';
      }),
    )
    .toBe(`${size.width}x${size.height}`);
}

/** Screen-space rect of the background image on the stage, plus its display scale. */
async function imageScreenRect(page: Page) {
  const box = await page.locator('[data-testid="capture-canvas"] .konvajs-content').boundingBox();
  if (!box) throw new Error('stage not visible');
  const r = await page.evaluate(() => {
    const K = (
      window as unknown as {
        Konva: {
          stages: {
            findOne: (s: string) => {
              getClientRect: () => { x: number; y: number; width: number; height: number };
              image: () => HTMLImageElement;
            };
          }[];
        };
      }
    ).Konva;
    const node = K.stages[0].findOne('Image');
    const rect = node.getClientRect();
    return { ...rect, scale: rect.width / node.image().width };
  });
  return { x: box.x + r.x, y: box.y + r.y, width: r.width, height: r.height, scale: r.scale };
}

/** The one red annotation rect on the stage, in IMAGE coordinates (as the app recorded it). */
async function redRectGeometry(page: Page) {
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
  return page.evaluate(() => {
    type R = {
      stroke: () => string;
      x: () => number;
      y: () => number;
      width: () => number;
      height: () => number;
    };
    const r = (
      window as unknown as { Konva: { stages: { find: (s: string) => R[] }[] } }
    ).Konva.stages[0]
      .find('Rect')
      .filter((q) => q.stroke() === '#ef4444')[0];
    return { x: r.x(), y: r.y(), width: r.width(), height: r.height() };
  });
}

/**
 * Draw a red rectangle with one side `inset` screen px inside the image's top
 * or bottom edge, and return its geometry in image coordinates. The drag STARTS
 * at that edge (a drag's start point is exact; its end can trail — lo-qwxg).
 * Top/bottom only: the canvas panel's resize handles cover the stage's left
 * and right ~10px (lo-eq6h), and at a 720px-tall viewport the bottom of the
 * STAGE sits under the app footer (lo-dhrb) — so a tall image uses its top.
 */
async function drawRectNearEdge(page: Page, edge: 'top' | 'bottom', inset = 2) {
  const img = await imageScreenRect(page);
  await page.getByTestId('tool-rect').click();
  const x1 = img.x + img.width / 2 - 15;
  const y1 = edge === 'top' ? img.y + inset : img.y + img.height - inset;
  const y2 = edge === 'top' ? y1 + 30 : y1 - 30;
  await page.mouse.move(x1, y1);
  await page.mouse.down();
  await page.mouse.move(x1 + 30, y2, { steps: 10 });
  await page.mouse.up();
  const rect = await redRectGeometry(page);
  // Let the slot record its annotations before a shortcut or slot switch.
  await page.evaluate(
    () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(null)))),
  );
  return rect;
}

interface PngStats {
  width: number;
  height: number;
  /** Edge rows/columns that are fully transparent. */
  transparentEdges: string[];
  /** Bounding box of annotation-red pixels, or null if none. */
  red: { minX: number; minY: number; maxX: number; maxY: number; count: number } | null;
}

async function decodePng(page: Page, file: string): Promise<PngStats> {
  const b64 = readFileSync(join(SCREENSHOT_DIR, file)).toString('base64');
  return page.evaluate(async (data) => {
    const img = new Image();
    img.src = `data:image/png;base64,${data}`;
    await img.decode();
    const w = img.width;
    const h = img.height;
    const cv = document.createElement('canvas');
    cv.width = w;
    cv.height = h;
    const ctx = cv.getContext('2d')!;
    ctx.drawImage(img, 0, 0);
    const px = ctx.getImageData(0, 0, w, h).data;
    const alpha = (x: number, y: number) => px[(y * w + x) * 4 + 3];
    const rowClear = (y: number) => {
      for (let x = 0; x < w; x++) if (alpha(x, y) !== 0) return false;
      return true;
    };
    const colClear = (x: number) => {
      for (let y = 0; y < h; y++) if (alpha(x, y) !== 0) return false;
      return true;
    };
    const transparentEdges: string[] = [];
    if (rowClear(0)) transparentEdges.push('top');
    if (rowClear(h - 1)) transparentEdges.push('bottom');
    if (colClear(0)) transparentEdges.push('left');
    if (colClear(w - 1)) transparentEdges.push('right');
    let red: PngStats['red'] = null;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4;
        if (px[i] > 200 && px[i + 1] < 100 && px[i + 2] < 100 && px[i + 3] > 200) {
          if (!red) red = { minX: x, minY: y, maxX: x, maxY: y, count: 0 };
          red.minX = Math.min(red.minX, x);
          red.minY = Math.min(red.minY, y);
          red.maxX = Math.max(red.maxX, x);
          red.maxY = Math.max(red.maxY, y);
          red.count++;
        }
      }
    }
    return { width: w, height: h, transparentEdges, red };
  }, b64);
}

test.describe('Saved canvas PNG is the screenshot, not the letterboxed stage [lo-srtz]', () => {
  test.afterAll(() => {
    for (const name of savedFiles) {
      try {
        unlinkSync(join(SCREENSHOT_DIR, name));
      } catch {
        /* best effort */
      }
    }
  });

  test('active slot: wide screenshot + edge annotation → native-size PNG, no transparent bands', async ({
    page,
  }) => {
    trackSaves(page);
    await resetShellStorage(page);
    await page.goto('/');

    await pasteSizedImage(page, WIDE);
    const img = await imageScreenRect(page);
    expect(img.scale).toBeLessThan(1); // the stage really letterboxes it
    const rect = await drawRectNearEdge(page, 'bottom');
    expect(rect.y + rect.height).toBeGreaterThan(WIDE.height - 20); // really near the edge

    const start = savedFiles.length;
    await page.keyboard.press('Control+s');
    await expect(page.getByTestId('screenshot-chip-0')).toBeVisible({ timeout: 15000 });
    await expect.poll(() => savedFiles.length).toBe(start + 1);

    const png = await decodePng(page, savedFiles[start]);
    expect({ width: png.width, height: png.height }).toEqual(WIDE);
    expect(png.transparentEdges).toEqual([]);
    // The annotation is in the file, where it was drawn, and its edge-side
    // stroke is not clipped.
    expect(png.red).not.toBeNull();
    expect(png.red!.count).toBeGreaterThan(100);
    // Sits where drawn: strokes at the recorded image coordinates (±stroke).
    expect(Math.abs(png.red!.minX - rect.x)).toBeLessThanOrEqual(3);
    expect(Math.abs(png.red!.maxX - (rect.x + rect.width))).toBeLessThanOrEqual(3);
    expect(Math.abs(png.red!.minY - rect.y)).toBeLessThanOrEqual(3);
    expect(Math.abs(png.red!.maxY - (rect.y + rect.height))).toBeLessThanOrEqual(3);
    // Not clipped: the edge-side stroke is fully inside the file.
    expect(png.red!.maxY).toBeGreaterThanOrEqual(Math.floor(rect.y + rect.height));
    expect(png.red!.maxY).toBeLessThan(WIDE.height - 1);
  });

  test('inactive slot (flattenSlot): tall screenshot + edge annotation → native-size PNG', async ({
    page,
  }) => {
    trackSaves(page);
    await resetShellStorage(page);
    await page.goto('/');

    await pasteSizedImage(page, TALL);
    const img = await imageScreenRect(page);
    expect(img.scale).toBeLessThan(1);
    const rect = await drawRectNearEdge(page, 'top');
    expect(rect.y).toBeLessThan(20); // really near the edge
    // A second slot becomes active, so the tall one is flattened offscreen.
    await pasteSizedImage(page, WIDE);

    const start = savedFiles.length;
    await page.keyboard.press('Control+s');
    await expect.poll(() => savedFiles.length, { timeout: 15000 }).toBe(start + 2);

    const pngs = await Promise.all(savedFiles.slice(start).map((f) => decodePng(page, f)));
    const tall = pngs.find((p) => p.height > p.width);
    const wide = pngs.find((p) => p.width > p.height);
    expect(tall && { width: tall.width, height: tall.height }).toEqual(TALL);
    expect(wide && { width: wide.width, height: wide.height }).toEqual(WIDE);
    for (const p of pngs) expect(p.transparentEdges).toEqual([]);

    expect(tall!.red).not.toBeNull();
    expect(tall!.red!.count).toBeGreaterThan(100);
    expect(Math.abs(tall!.red!.minY - rect.y)).toBeLessThanOrEqual(3);
    expect(Math.abs(tall!.red!.maxY - (rect.y + rect.height))).toBeLessThanOrEqual(3);
    expect(Math.abs(tall!.red!.minX - rect.x)).toBeLessThanOrEqual(3);
    // Not clipped: the edge-side stroke is fully inside the file.
    expect(tall!.red!.minY).toBeLessThanOrEqual(Math.ceil(rect.y));
    expect(tall!.red!.minY).toBeGreaterThan(0);
    expect(wide!.red).toBeNull();
  });
});
