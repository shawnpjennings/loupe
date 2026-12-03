import type { Page } from '@playwright/test';

/** Left fraction — clear of the floating tool dock (~72px on narrow panels). */
const MIN_X_FRAC = 0.38;

function clampX(frac: number): number {
  return Math.max(frac, MIN_X_FRAC);
}

function stageLocator(page: Page) {
  return page.locator('[data-testid="capture-canvas"] .konvajs-content');
}

function stagePosition(box: { width: number; height: number }, point: { x: number; y: number }) {
  return {
    x: box.width * clampX(point.x),
    y: box.height * point.y,
  };
}

/**
 * Draw on the Konva stage using fractions of the stage box (0–1).
 * Keeps strokes inside the canvas panel and right of the floating toolbar dock.
 */
export async function drawOnKonvaStage(
  page: Page,
  start: { x: number; y: number },
  end: { x: number; y: number },
  opts?: { steps?: number },
): Promise<void> {
  const stage = stageLocator(page);
  await stage.waitFor({ state: 'visible', timeout: 10_000 });

  const box = await stage.boundingBox();
  if (!box) throw new Error('Konva stage not found');

  const x1 = box.x + box.width * clampX(start.x);
  const y1 = box.y + box.height * start.y;
  const x2 = box.x + box.width * clampX(end.x);
  const y2 = box.y + box.height * end.y;

  await page.mouse.move(x1, y1);
  await page.mouse.down();
  await page.mouse.move(x2, y2, { steps: opts?.steps ?? 5 });
  await page.mouse.up();
  await page.waitForTimeout(200);
}

/** Click on the Konva stage (position relative to stage — Konva pointer events). */
export async function clickOnKonvaStage(
  page: Page,
  point: { x: number; y: number },
): Promise<void> {
  const stage = stageLocator(page);
  await stage.waitFor({ state: 'visible', timeout: 10_000 });

  const box = await stage.boundingBox();
  if (!box) throw new Error('Konva stage not found');

  await stage.click({ position: stagePosition(box, point), force: true });
  await page.waitForTimeout(150);
}

/** Double-click on the Konva stage to edit text annotations. */
export async function dblClickOnKonvaStage(
  page: Page,
  point: { x: number; y: number },
): Promise<void> {
  const stage = stageLocator(page);
  await stage.waitFor({ state: 'visible', timeout: 10_000 });

  const box = await stage.boundingBox();
  if (!box) throw new Error('Konva stage not found');

  await stage.dblclick({ position: stagePosition(box, point), force: true });
  await page.waitForTimeout(150);
}

/** Double-click at viewport coordinates — Konva needs events on the stage, not page.mouse. */
export async function dblClickKonvaAtViewport(page: Page, x: number, y: number): Promise<void> {
  const stage = stageLocator(page);
  await stage.waitFor({ state: 'visible', timeout: 10_000 });

  const box = await stage.boundingBox();
  if (!box) throw new Error('Konva stage not found');

  await stage.dblclick({ position: { x: x - box.x, y: y - box.y }, force: true });
  await page.waitForTimeout(150);
}
