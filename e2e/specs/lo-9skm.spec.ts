import { test, expect } from '../fixtures';
import { join } from 'node:path';
import { bdDeleteTestBead } from '../helpers/bd-helpers';
import { TEST_WORKSPACE } from '../helpers/test-workspace';

/**
 * lo-9skm — Structured AC builder. Four toggles (CODE / BROWSER / USER REQ /
 * CUSTOM) above Priority compose the real `acceptance_criteria` field for every
 * type; editing a bead parses it back into the toggles and preserves checked
 * state. CODE + BROWSER are pre-checked on a new bead.
 */
// The suite's own workspace, never the repo's .beads (lo-od5g).
const WORKSPACE_ROOT = TEST_WORKSPACE;
const SERVER_PORT = Number(process.env.PORT || 3002);
const BASE_URL = `http://localhost:${SERVER_PORT}`;
const createdBeadIds: string[] = [];

async function acOf(id: string): Promise<string | undefined> {
  const body = await (await fetch(`${BASE_URL}/api/issues/${id}`)).json();
  return body.acceptance_criteria;
}

async function selectBead(page: import('@playwright/test').Page, id: string): Promise<void> {
  await page.getByTestId('right-sidebar').first().waitFor({ state: 'visible', timeout: 15000 });
  // Re-dispatch until it lands: the event can fire before App's window listener
  // attaches (lost), and single-bead getBead is slow (~2s via bd CLI).
  await expect(async () => {
    await page.evaluate((beadId) => {
      window.dispatchEvent(new CustomEvent('loupe:select-bead', { detail: { id: beadId } }));
    }, id);
    await expect(page.getByTestId('bead-editor-id')).toHaveText(id, { timeout: 3000 });
  }).toPass({ timeout: 20000 });
}

test.describe('Structured AC builder [lo-9skm]', () => {
  test.afterAll(async () => {
    for (const id of createdBeadIds) await bdDeleteTestBead(id, WORKSPACE_ROOT);
  });

  test('new bead composes acceptance_criteria from the toggles', async ({ page }) => {
    await page.goto('/');
    await page.getByTestId('issue-form').waitFor({ state: 'visible', timeout: 15000 });

    // CODE + BROWSER pre-checked; USER REQ + CUSTOM off.
    await expect(page.getByTestId('ac-toggle-code')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('ac-toggle-browser')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('ac-toggle-userreq')).toHaveAttribute('aria-pressed', 'false');

    await page.getByTestId('issue-title').fill('lo-9skm new-bead AC');
    await page.getByTestId('ac-toggle-userreq').click();
    await page.getByTestId('ac-input-userreq').fill('workspace switcher in header');
    await page.getByTestId('ac-toggle-custom').click();
    await page.getByTestId('ac-input-custom').fill('first custom\nsecond custom');
    await page.getByTestId('create-bead').click();

    await expect(page.getByTestId('bead-created')).toBeVisible({ timeout: 15000 });
    const newId = (await page.getByTestId('created-bead-id').textContent())?.trim();
    expect(newId).toBeTruthy();
    if (newId) createdBeadIds.push(newId);

    await expect
      .poll(() => acOf(newId!), { timeout: 15000 })
      .toBe(
        [
          '- [ ] CODE PASS — agent must test using code',
          '- [ ] BROWSER PASS — agent must test using browser',
          '- [ ] USER REQ — workspace switcher in header',
          '- [ ] first custom',
          '- [ ] second custom',
        ].join('\n'),
      );
  });

  test('editing a bead parses AC into the toggles and preserves checked state', async ({
    page,
  }) => {
    const ac = '- [x] CODE PASS — already verified\n- [ ] USER REQ — login flow\n- [ ] bespoke';
    const resp = await fetch(`${BASE_URL}/api/issues`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: 'lo-9skm edit AC',
        type: 'task',
        priority: 3,
        acceptance_criteria: ac,
      }),
    });
    const beadId = (await resp.json()).id as string;
    expect(beadId).toBeTruthy();
    createdBeadIds.push(beadId);

    await page.goto('/');
    await selectBead(page, beadId);

    // Toggles + inputs reflect the stored AC.
    await expect(page.getByTestId('ac-toggle-code')).toHaveAttribute('aria-pressed', 'true', {
      timeout: 15000,
    });
    await expect(page.getByTestId('ac-toggle-browser')).toHaveAttribute('aria-pressed', 'false');
    await expect(page.getByTestId('ac-toggle-userreq')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('ac-input-code')).toHaveValue('already verified');
    await expect(page.getByTestId('ac-input-userreq')).toHaveValue('login flow');

    // Save unchanged → AC round-trips, preserving the [x].
    await page.getByTestId('bead-editor-save').click();
    await expect(page.getByTestId('bead-editor-toast')).toBeVisible({ timeout: 15000 });
    await expect.poll(() => acOf(beadId), { timeout: 15000 }).toBe(ac);
  });
});
