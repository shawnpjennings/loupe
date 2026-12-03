import { test, expect } from '../fixtures';
import type { Page } from '@playwright/test';
import { altWsPath, setupAltWorkspace, teardownAltWorkspace } from '../helpers/alt-workspace';
import { ensureLoupeWorkspace } from '../helpers/ensure-loupe-workspace';

/**
 * lo-beb0 — while a bead's detail loads with no List preview to seed it (opened
 * from a parent pill, a Children row, a toast), the editor showed its useState
 * defaults: P2 highlighted, type BUG with the bug fields, status OPEN, an empty
 * title, all looking live. The robot user read that as data loss. Now nothing
 * is selected until the bead loads, the title says it is loading, and the
 * disabled fields are visibly dimmed. A preview-seeded open (row click) still
 * shows the preview's values during the load (lo-cs1c).
 */
const API = `http://127.0.0.1:${Number(process.env.PORT || 3013)}`;

async function useAlt(): Promise<void> {
  const sw = await fetch(`${API}/api/workspace/switch`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ path: altWsPath() }),
    signal: AbortSignal.timeout(90_000),
  });
  expect(sw.status).toBe(200);
}

async function holdDetail(page: Page, id: string, ms: number): Promise<void> {
  await page.route(`**/api/issues/${id}`, async (route) => {
    if (route.request().method() !== 'GET') return route.fallback();
    await new Promise((r) => setTimeout(r, ms));
    await route.fallback();
  });
}

async function selectedPriorities(page: Page): Promise<string[]> {
  return page
    .getByTestId('bead-editor')
    .getByTestId('priority-selector')
    .locator('button[aria-pressed="true"]')
    .evaluateAll((els) => els.map((e) => e.textContent ?? ''));
}

test.describe('The editor shows a loading state, not P2 / BUG defaults [lo-beb0]', () => {
  test.describe.configure({ timeout: 180_000 });
  let beadId = '';

  test.beforeAll(async () => {
    test.setTimeout(180_000);
    await setupAltWorkspace();
    await useAlt();
    const r = await fetch(`${API}/api/issues`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: 'beb0 P1 task', type: 'task', priority: 1, description: 'x' }),
      signal: AbortSignal.timeout(90_000),
    });
    expect(r.status).toBeLessThan(300);
    beadId = String(((await r.json()) as { id: string }).id);
  });

  test.afterAll(async () => {
    await ensureLoupeWorkspace().catch(() => undefined);
    await teardownAltWorkspace();
  });

  test('opened with no preview and the detail held 5 s: nothing selected, dimmed, then the real values', async ({
    page,
  }) => {
    await useAlt();
    await page.goto('/');
    await expect(page.getByTestId(`issue-${beadId}`)).toBeVisible({ timeout: 20_000 });
    await holdDetail(page, beadId, 5_000);
    await page.evaluate(
      (id) => window.dispatchEvent(new CustomEvent('loupe:select-bead', { detail: { id } })),
      beadId,
    );

    const editor = page.getByTestId('bead-editor');
    await expect(editor).toBeVisible({ timeout: 10_000 });
    const title = page.getByTestId('bead-editor-title');
    await expect(title).toBeDisabled();
    await expect(title).toHaveAttribute('placeholder', 'Loading…');

    // No priority, no type, no status picked; no bug-only fields.
    expect(await selectedPriorities(page)).toEqual([]);
    await expect(
      editor.locator('[data-testid^="bead-editor-type-"][aria-pressed="true"]'),
    ).toHaveCount(0);
    await expect(page.getByTestId('bead-editor-type-selected-label')).toContainText('…');
    await expect(page.getByTestId('bead-editor-status')).toHaveValue('');
    await expect(editor.getByTestId('dynamic-type-fields')).toHaveCount(0);

    // Disabled fields are visibly dimmed.
    const opacity = await title.evaluate((el) => Number(getComputedStyle(el).opacity));
    expect(opacity).toBeLessThan(0.8);

    // The real values arrive.
    await expect(title).toHaveValue('beb0 P1 task', { timeout: 15_000 });
    await expect(title).toBeEnabled();
    expect(await selectedPriorities(page)).toEqual(['P1']);
    await expect(page.getByTestId('bead-editor-type-task')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('bead-editor-status')).toHaveValue('open');
    expect(await title.evaluate((el) => Number(getComputedStyle(el).opacity))).toBe(1);
  });

  test('opened from a List row, the preview values show during the load (lo-cs1c)', async ({
    page,
  }) => {
    await useAlt();
    await page.goto('/');
    const row = page.getByTestId(`issue-${beadId}`);
    await expect(row).toBeVisible({ timeout: 20_000 });
    await holdDetail(page, beadId, 4_000);
    await row.click();
    const title = page.getByTestId('bead-editor-title');
    await expect(title).toHaveValue('beb0 P1 task', { timeout: 5_000 });
    await expect(title).toBeDisabled();
    expect(await selectedPriorities(page)).toEqual(['P1']);
    await expect(page.getByTestId('bead-editor-type-task')).toHaveAttribute('aria-pressed', 'true');
    await expect(title).toBeEnabled({ timeout: 15_000 });
  });
});
