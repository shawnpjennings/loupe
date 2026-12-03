import type { Page } from '@playwright/test';
import { test, expect } from '../fixtures';
import { ensureLoupeWorkspace, gotoWithLoupeWorkspace } from '../helpers/ensure-loupe-workspace';
import { openWorkspaceMenu } from '../helpers/open-workspace-list';

/**
 * lo-2yj6 — the only workspace selector lived in the List panel, so Kanban,
 * Table or Focus without the List panel had no way to change workspace
 * (Shawn, 2026-10-07). It now lives in the app header as `WORKSPACE name ▾`;
 * its menu holds Setup / Scan / Browse, a note that switching affects every
 * open tab, and the workspace list.
 *
 * Runs on an isolated test server (temp LOUPE_HOME), so switching here never
 * touches the user's live app; afterAll switches the test server back to loupe.
 */
test.describe('Workspace selector in the header [lo-2yj6]', () => {
  test.afterAll(async () => {
    await ensureLoupeWorkspace();
  });

  async function hideListPanel(page: Page): Promise<void> {
    if (await page.getByTestId('sidebar').isVisible().catch(() => false)) {
      await page.getByTestId('panel-toggle-beadList').click();
    }
    await expect(page.getByTestId('sidebar')).toHaveCount(0);
  }

  test('Kanban with the List panel hidden: switch workspace from the header and back', async ({
    page,
  }) => {
    await gotoWithLoupeWorkspace(page);
    await page.getByTestId('nav-kanban').click();
    await hideListPanel(page);

    const active = page.getByTestId('active-workspace');
    await expect(page.getByTestId('app-chrome').getByTestId('workspace-switcher')).toBeVisible();
    await expect(active).toContainText(/loupe/i);

    await openWorkspaceMenu(page);
    await expect(page.getByTestId('workspace-switch-note')).toContainText('every open Loupe tab');

    // Pick any other valid workspace from the menu (invalid ones are disabled).
    const names = page.locator(
      '[data-testid="workspace-list"] button[data-testid="workspace-name"]:not([disabled])',
    );
    const target = names.filter({ hasNotText: /^loupe$/i }).first();
    const targetName = (await target.innerText()).trim();
    expect(targetName.toLowerCase()).not.toBe('loupe');
    await target.click();

    // The header shows the new workspace, the menu closes, Kanban is still up.
    await expect(active).toContainText(new RegExp(targetName, 'i'), { timeout: 20_000 });
    await expect(page.getByTestId('workspace-menu')).not.toBeVisible();
    await expect(page).toHaveTitle(new RegExp(targetName, 'i'));
    await expect(page.getByTestId('kanban-panel')).toBeVisible();

    // And back again, still without the List panel.
    await openWorkspaceMenu(page);
    await names.filter({ hasText: /^loupe$/i }).click();
    await expect(active).toContainText(/loupe/i, { timeout: 20_000 });
  });

  test('Table and Focus views also reach the selector with the List panel hidden', async ({
    page,
  }) => {
    await gotoWithLoupeWorkspace(page);
    await hideListPanel(page);

    await page.getByTestId('nav-table').click();
    await expect(page.getByTestId('table-panel')).toBeVisible();
    await openWorkspaceMenu(page);
    await expect(page.getByTestId('setup-toggle')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('workspace-menu')).not.toBeVisible();

    await page.getByRole('button', { name: 'Focus' }).click();
    await expect(page.getByTestId('active-workspace')).toBeVisible();
    await openWorkspaceMenu(page);
    await expect(page.getByTestId('workspace-list')).toBeVisible();
  });

  test('a click outside closes the menu; the header still fits on one row at 1280px', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await gotoWithLoupeWorkspace(page);

    await openWorkspaceMenu(page);
    await page.mouse.click(1200, 700);
    await expect(page.getByTestId('workspace-menu')).not.toBeVisible();

    // No two groups in the header card overlap.
    const overlaps = await page.evaluate(() => {
      const card = document.querySelector('[data-testid="app-chrome"] .app-chrome-card');
      if (!card) return -1;
      const boxes = [...card.children].map((el) => el.getBoundingClientRect());
      let n = 0;
      for (let i = 0; i < boxes.length; i++) {
        for (let j = i + 1; j < boxes.length; j++) {
          const a = boxes[i];
          const b = boxes[j];
          if (
            a.width &&
            b.width &&
            a.left < b.right - 1 &&
            b.left < a.right - 1 &&
            a.top < b.bottom - 1 &&
            b.top < a.bottom - 1
          ) {
            n++;
          }
        }
      }
      return n;
    });
    expect(overlaps).toBe(0);

    // And nothing wraps: the selector shrinks (truncating the name) rather than
    // pushing Reset / New Bead onto a second row (lo-acb keeps New Bead top-right).
    const rows = await page.evaluate(() => {
      const card = document.querySelector('[data-testid="app-chrome"] .app-chrome-card');
      if (!card) return -1;
      const centers = [...card.children].map((el) => {
        const r = el.getBoundingClientRect();
        return Math.round((r.top + r.bottom) / 2 / 20);
      });
      return new Set(centers).size;
    });
    expect(rows).toBe(1);
    const newBead = await page.getByTestId('create-bead-btn').boundingBox();
    expect(newBead!.x).toBeGreaterThan(1280 * 0.6);
  });
});
