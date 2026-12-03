import { test, expect } from '../fixtures';
import { useFixtureBoard } from '../helpers/kanban-drag';

/**
 * lo-f9v8 — position:fixed UI rendered inside a CSS-transformed grid panel is
 * laid out relative to that panel, not the viewport:
 *  - the Kanban card hover popover rendered hundreds of px away (often off-screen);
 *  - IssueForm's separate "Bead created · Undo" toast landed inside the Detail
 *    panel, covering the NEW ISSUE button.
 * Popover is now portaled to <body>; Undo moved onto the app-level CREATED toast
 * (Shawn's call, 2026-10-03). All writes are intercepted — nothing is persisted.
 */
test.describe('Fixed-position UI is placed in viewport coordinates [lo-f9v8]', () => {
  test.use({ viewport: { width: 1600, height: 1200 } });

  test('kanban hover popover renders beside the card, on screen', async ({ page }) => {
    await useFixtureBoard(page);
    await page.goto('/kanban');
    const card = page.getByTestId('kanban-card-kfx-open-1');
    await card.waitFor({ state: 'visible', timeout: 30_000 });
    const cb = (await card.boundingBox())!;
    await card.hover();
    const popover = page.getByTestId('kanban-hover-popover-kfx-open-1');
    await expect(popover).toBeVisible({ timeout: 8_000 });
    const pb = (await popover.boundingBox())!;
    // Right of the card (8px gap) at the card's top, or below it if no room —
    // either way adjacent to the card and inside the viewport.
    const beside = Math.abs(pb.x - (cb.x + cb.width + 8)) <= 2 && Math.abs(pb.y - cb.y) <= 2;
    const below = Math.abs(pb.y - (cb.y + cb.height + 8)) <= 2 && Math.abs(pb.x - cb.x) <= 2;
    expect(beside || below, JSON.stringify({ cb, pb })).toBe(true);
    expect(pb.y + pb.height).toBeLessThanOrEqual(1200);
  });

  test('one CREATED toast at the viewport corner carries Undo; Created buttons stay clickable', async ({
    page,
  }) => {
    const calls: string[] = [];
    await page.route('**/api/**', (route) => {
      const req = route.request();
      const path = new URL(req.url()).pathname;
      if (req.method() === 'GET') return route.continue();
      calls.push(`${req.method()} ${path}`);
      if (req.method() === 'POST' && path === '/api/issues') {
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: '{"id":"lo-f9v8fake","title":"lo-f9v8 undo probe"}',
        });
      }
      if (req.method() === 'DELETE') {
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: '{"success":true}',
        });
      }
      return route.fulfill({ status: 500, body: '{"error":"intercepted"}' });
    });

    await page.goto('/');
    await expect(page.getByTestId('issue-form')).toBeVisible({ timeout: 30_000 });
    await page.getByTestId('issue-title').fill('lo-f9v8 undo probe');
    await page.getByTestId('issue-form').evaluate((el) => el.scrollTo(0, el.scrollHeight));
    await page.getByTestId('create-bead').click();
    await expect(page.getByTestId('bead-created')).toBeVisible({ timeout: 15_000 });

    const toast = page.getByTestId('undo-toast');
    await expect(toast).toHaveCount(1);
    await expect(toast).toContainText('lo-f9v8fake');
    const tb = (await toast.boundingBox())!;
    expect(1600 - (tb.x + tb.width)).toBeLessThanOrEqual(24); // viewport right edge
    expect(1200 - (tb.y + tb.height)).toBeLessThanOrEqual(24); // viewport bottom edge

    // Nothing sits on top of the Created panel's buttons any more.
    for (const id of ['new-issue', 'copy-bead-id']) {
      const uncovered = await page.getByTestId(id).evaluate((el) => {
        const b = el.getBoundingClientRect();
        return el.contains(document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2));
      });
      expect(uncovered, id).toBe(true);
    }

    await page.getByTestId('undo-create').click();
    await expect.poll(() => calls).toContain('DELETE /api/issues/lo-f9v8fake');
    await expect(page.getByTestId('bead-created')).not.toBeVisible();
    await expect(page.getByTestId('issue-form')).toBeVisible();
    await expect(page.getByTestId('bead-editor')).not.toBeVisible(); // Undo didn't also "open"
  });
});
