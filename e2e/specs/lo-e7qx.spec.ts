import type { Page } from '@playwright/test';
import { test, expect } from '../fixtures';

/**
 * lo-e7qx — with List + Detail + Canvas on, opening the Table panel dropped it
 * on top of the Detail form. Since lo-41lp a newly shown panel is placed in free
 * grid space. For Table, Kanban and Mission at 1280 / 1600 / 1980: open it
 * beside the Capture panels and assert no two visible panels intersect.
 * (Panels stay free-floating — a user may still drag one over another.)
 * Read-only.
 */
type Box = { id: string; x: number; y: number; w: number; h: number };

function boxes(page: Page): Promise<Box[]> {
  return page.evaluate(() =>
    [...document.querySelectorAll('[data-panel-id]')]
      .map((el) => {
        const r = el.closest('.react-grid-item')!.getBoundingClientRect();
        return { id: el.getAttribute('data-panel-id') ?? '', x: r.x, y: r.y, w: r.width, h: r.height };
      })
      .filter((b) => b.w > 0),
  );
}

function overlaps(list: Box[]): string[] {
  const out: string[] = [];
  for (let i = 0; i < list.length; i++) {
    for (let j = i + 1; j < list.length; j++) {
      const a = list[i];
      const b = list[j];
      // 1px tolerance for sub-pixel rounding at shared edges
      if (a.x < b.x + b.w - 1 && b.x < a.x + a.w - 1 && a.y < b.y + b.h - 1 && b.y < a.y + a.h - 1) {
        out.push(`${a.id}×${b.id}`);
      }
    }
  }
  return out;
}

test.describe('A newly opened panel never lands on another [lo-e7qx]', () => {
  for (const width of [1280, 1600, 1980]) {
    for (const [panel, toggle] of [
      ['table', 'panel-toggle-table'],
      ['kanban', 'panel-toggle-board'],
      ['mission', 'panel-toggle-mission'],
    ] as const) {
      test(`${panel} beside List + Detail + Canvas at ${width}px`, async ({ page }) => {
        await page.setViewportSize({ width, height: 1000 });
        await page.goto('/');
        await page.evaluate(() => localStorage.clear());
        await page.goto('/');
        await expect(page.getByTestId(toggle)).toBeVisible({ timeout: 20000 });

        await page.getByTestId(toggle).click();
        await expect(page.locator(`[data-panel-id="${panel}"]`)).toBeVisible();
        const list = await boxes(page);
        expect(list.map((b) => b.id).sort()).toEqual(['beadDetail', 'beadList', 'canvas', panel].sort());
        expect(overlaps(list)).toEqual([]);
      });
    }
  }
});
