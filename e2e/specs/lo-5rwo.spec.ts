import { test, expect } from '../fixtures';
import { bdDeleteTestBead } from '../helpers/bd-helpers';
import { TEST_WORKSPACE } from '../helpers/test-workspace';

/**
 * lo-5rwo — Portaled/fixed overlays must clear the focused-panel z-index band.
 * PanelShell used to give a focused panel an UNBOUNDED climbing z-index (100+),
 * so overlays below it (toasts z-60, palette z-60, dialogs z-50) rendered behind
 * a panel. Fix: panels now re-rank within a bounded band [100..103]; all overlays
 * sit at 1000+ (toasts 1100). See the z-index scale in client/src/index.css.
 */
// The suite's own workspace, never the repo's .beads (lo-od5g).
const WORKSPACE_ROOT = TEST_WORKSPACE;
const SERVER_PORT = Number(process.env.PORT || 3002);
const BASE_URL = `http://localhost:${SERVER_PORT}`;
const createdBeadIds: string[] = [];

const PANEL_IDS = ['beadList', 'beadDetail', 'canvas', 'view'];

/** Fire the panel bring-to-front handler (onMouseDownCapture on the data-panel-id node). */
async function focusAllPanels(
  page: import('@playwright/test').Page,
  rounds: number,
): Promise<void> {
  await page.evaluate(
    ({ ids, n }) => {
      for (let r = 0; r < n; r++) {
        for (const id of ids) {
          document
            .querySelector(`[data-panel-id="${id}"]`)
            ?.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
        }
      }
    },
    { ids: PANEL_IDS, n: rounds },
  );
}

test.describe('Overlays clear the panel z-index band [lo-5rwo]', () => {
  test.afterAll(async () => {
    for (const id of createdBeadIds) await bdDeleteTestBead(id, WORKSPACE_ROOT);
  });

  test('focused-panel z-index stays bounded (no unbounded climb)', async ({ page }) => {
    await page.goto('/');
    await page.getByTestId('right-sidebar').first().waitFor({ state: 'visible' });

    await focusAllPanels(page, 25); // 100 bring-to-front calls
    const maxPanelZ = await page.evaluate((ids) => {
      return Math.max(
        ...ids.map((id) => {
          const el = document.querySelector(`[data-panel-id="${id}"]`)?.closest('.react-grid-item');
          return el ? Number(getComputedStyle(el).zIndex) || 0 : 0;
        }),
      );
    }, PANEL_IDS);

    // Old behavior would reach ~200 after this many focuses; bounded band caps it.
    expect(maxPanelZ).toBeLessThan(110);
  });

  test('a full-screen overlay renders above a focused panel', async ({ page }) => {
    await page.goto('/');
    await page.getByTestId('right-sidebar').first().waitFor({ state: 'visible' });
    await focusAllPanels(page, 25);

    // Open the command palette (now z-1000) and hit-test the viewport centre.
    await page.keyboard.press('Control+k');
    const result = await page.evaluate(() => {
      const overlay = [...document.querySelectorAll('div')].find(
        (d) => getComputedStyle(d).position === 'fixed' && getComputedStyle(d).zIndex === '1000',
      );
      if (!overlay) return { overlayZ: null, insideOverlay: false };
      const cx = Math.floor(window.innerWidth / 2);
      const cy = Math.floor(window.innerHeight / 2);
      const topEl = document.elementFromPoint(cx, cy);
      return {
        overlayZ: getComputedStyle(overlay).zIndex,
        insideOverlay: !!(topEl && overlay.contains(topEl)),
      };
    });
    expect(result.overlayZ).toBe('1000');
    expect(result.insideOverlay).toBe(true);
  });

  test('BeadEditor save toast renders on top of a focused panel', async ({ page }) => {
    // Throwaway bead to drive a save toast.
    const resp = await fetch(`${BASE_URL}/api/issues`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: 'lo-5rwo toast bead', type: 'task', priority: 3 }),
    });
    const beadId = (await resp.json()).id as string;
    expect(beadId).toBeTruthy();
    createdBeadIds.push(beadId);

    await page.goto('/');
    await page.getByTestId('right-sidebar').first().waitFor({ state: 'visible' });
    await page.evaluate((id) => {
      window.dispatchEvent(new CustomEvent('loupe:select-bead', { detail: { id } }));
    }, beadId);
    await expect(page.getByTestId('bead-editor-id')).toHaveText(beadId, { timeout: 15000 });

    // Raise panels above the toast's old z.
    await focusAllPanels(page, 25);

    // Save → toast → hit-test, retried as a unit: the save is an idempotent
    // update on this throwaway bead, and the toast auto-dismisses after 3s, so a
    // single attempt can race (or hit a transient WSL ERR_NETWORK_CHANGED). toPass
    // re-saves until the toast appears AND is the topmost element at its centre.
    await expect(async () => {
      await page.getByTestId('bead-editor-save').click();
      await expect(page.getByTestId('bead-editor-toast')).toBeVisible({ timeout: 4000 });
      const onTop = await page.evaluate(() => {
        const el = document.querySelector('[data-testid="bead-editor-toast"]');
        if (!el) return false;
        const r = el.getBoundingClientRect();
        const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        return !!(top && (el === top || el.contains(top)));
      });
      expect(onTop).toBe(true);
    }).toPass({ timeout: 25000 });
  });
});
