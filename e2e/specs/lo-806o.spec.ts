import { test, expect } from '../fixtures';
import type { Page } from '@playwright/test';
import { altWsPath, setupAltWorkspace, teardownAltWorkspace } from '../helpers/alt-workspace';
import { ensureLoupeWorkspace } from '../helpers/ensure-loupe-workspace';

/**
 * lo-806o — save feedback (robot-user test):
 *  1. Ctrl+Enter inside a text box (the hint says "Ctrl+Enter to save") gave no sign it saved;
 *  2. Save showed "SAVING…" AND "DUPLICATING." at once (one busy flag for both buttons);
 *  3. a priority or status click changed nothing until Save, with no unsaved marker near it;
 *  4. the List kept the old priority for ~3 s after "Saved";
 *  5. the editor offered P0–P3 while the List has a P4 group.
 * This covers 1–5 in a throwaway workspace.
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

async function openBead(page: Page, id: string, title: string): Promise<void> {
  const row = page.getByTestId(`issue-${id}`);
  await expect(row).toBeVisible({ timeout: 20_000 });
  await row.click();
  const t = page.getByTestId('bead-editor-title');
  await expect(t).toHaveValue(title, { timeout: 15_000 });
  await expect(t).toBeEnabled();
}

test.describe('Save feedback in the bead editor [lo-806o]', () => {
  test.describe.configure({ timeout: 180_000 });
  let beadId = '';

  test.beforeAll(async () => {
    test.setTimeout(180_000);
    await setupAltWorkspace();
    await useAlt();
    const r = await fetch(`${API}/api/issues`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: '806o bead', type: 'task', priority: 2, description: 'x' }),
      signal: AbortSignal.timeout(90_000),
    });
    expect(r.status).toBeLessThan(300);
    beadId = String(((await r.json()) as { id: string }).id);
  });

  test.afterAll(async () => {
    await ensureLoupeWorkspace().catch(() => undefined);
    await teardownAltWorkspace();
  });

  test('Ctrl+Enter in a text box saves with a toast; only Save shows busy; unsaved marker; P4 offered', async ({
    page,
  }) => {
    await useAlt();
    await page.goto('/');
    await openBead(page, beadId, '806o bead');

    // 5. P4 is offered.
    await expect(page.getByTestId('bead-editor').getByTestId('priority-p4')).toBeVisible();

    // 3. A priority click shows an unsaved marker right away.
    await expect(page.getByTestId('bead-editor-unsaved')).toHaveCount(0);
    await page.getByTestId('bead-editor').getByTestId('priority-p1').click();
    await expect(page.getByTestId('bead-editor-unsaved')).toBeVisible();

    // 1 + 2. Ctrl+Enter inside the custom AC textarea saves; Duplicate never says it is busy.
    let sawDuplicating = false;
    await page.exposeFunction('__dupSeen', () => {
      sawDuplicating = true;
    });
    await page.evaluate(() => {
      const btn = document.querySelector('[data-testid="bead-editor-duplicate"]');
      if (!btn) return;
      new MutationObserver(() => {
        if (/duplicating/i.test(btn.textContent ?? '')) {
          (window as unknown as { __dupSeen: () => void }).__dupSeen();
        }
      }).observe(btn, { childList: true, characterData: true, subtree: true });
    });
    const custom = page.getByTestId('ac-input-custom');
    if (!(await custom.isVisible())) await page.getByTestId('ac-toggle-custom').click();
    await custom.click();
    await custom.pressSequentially('saved with ctrl enter');
    await custom.press('ControlOrMeta+Enter');
    await expect(page.getByTestId('bead-editor-toast')).toContainText(`Saved ${beadId}`, {
      timeout: 20_000,
    });
    expect(sawDuplicating).toBe(false);
    await expect(page.getByTestId('bead-editor-unsaved')).toHaveCount(0);

    // 4. The List shows P1 as soon as the save lands (well inside the 5 s poll).
    await expect(page.getByTestId(`issue-${beadId}`)).toContainText('P1', { timeout: 1_500 });
  });
});
