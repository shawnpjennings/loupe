import { test, expect } from '../fixtures';
import type { Page, Route } from '@playwright/test';
import { useBeadCleanup, createTrackedBead } from '../helpers/bead-cleanup';
import { waitForBeadRow } from '../helpers/wait-for-bead';
import { openBeadEditor } from '../helpers/open-bead-editor';
import { TEST_WORKSPACE } from '../helpers/test-workspace';

/**
 * lo-6fx0 — BeadEditor save/delete feedback must not block on bookkeeping.
 *
 * Save is durable once PUT /api/issues/:id resolves; the follow-up GET only
 * re-syncs related deps. Before this fix the Save button sat on "Saving..." for
 * PUT + a serialized GET (1.3–4.8s measured). Delete kept the editor mounted
 * until the DELETE commit landed (~6s live). The deterministic tests below hold
 * the bookkeeping request open with page.route so "responds before it lands"
 * is asserted, not inferred from timing; the first test measures the real
 * click→feedback latency against the actual backend and logs it.
 */
// The suite's own workspace, never the repo's .beads (lo-od5g).
const WORKSPACE_ROOT = TEST_WORKSPACE;
const SERVER_PORT = Number(process.env.PORT || 3002);
const API = `http://127.0.0.1:${SERVER_PORT}`;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Route matcher for exactly /api/issues/<id> (not /api/issues/<id>/something). */
const beadUrl = (id: string) => new RegExp(`/api/issues/${id}(\\?.*)?$`);

async function openFresh(
  page: Page,
  request: import('@playwright/test').APIRequestContext,
  beads: string[],
  label: string,
): Promise<string> {
  const id = await createTrackedBead(
    request,
    API,
    {
      title: `lo-6fx0 ${label} ${Date.now()}`,
      type: 'task',
      priority: 4,
      description: 'lo-6fx0 spec bead',
    },
    beads,
  );
  await page.goto('/');
  await waitForBeadRow(page, id);
  await openBeadEditor(page, id);
  return id;
}

/** Installs an in-page observer recording performance.now() marks for one click. */
async function installMarks(page: Page, clickTestId: string): Promise<void> {
  await page.evaluate((clickId) => {
    type Marks = Record<string, number>;
    const w = window as unknown as { __lo6fx0: Marks };
    const m: Marks = {};
    w.__lo6fx0 = m;
    document.addEventListener(
      'click',
      (e) => {
        const t = e.target as HTMLElement | null;
        if (m.click == null && t?.closest(`[data-testid="${clickId}"]`))
          m.click = performance.now();
      },
      { capture: true },
    );
    const check = () => {
      if (m.click == null) return;
      const now = performance.now();
      const save = document.querySelector('[data-testid="bead-editor-save"]');
      const text = save?.textContent ?? '';
      if (m.saving == null && text === 'Saving...') m.saving = now;
      if (m.saving != null && m.idle == null && text === 'Save') m.idle = now;
      const toast = document.querySelector('[data-testid="bead-editor-toast"]');
      if (m.toast == null && toast?.textContent?.startsWith('Saved')) m.toast = now;
      if (m.closed == null && !document.querySelector('[data-testid="bead-editor"]')) {
        m.closed = now;
      }
    };
    new MutationObserver(check).observe(document.body, {
      subtree: true,
      childList: true,
      characterData: true,
      attributes: true,
    });
  }, clickTestId);
}

async function readMarks(page: Page): Promise<Record<string, number>> {
  return page.evaluate(() => (window as unknown as { __lo6fx0: Record<string, number> }).__lo6fx0);
}

test.describe('lo-6fx0 — editor save/delete respond when the write is durable', () => {
  test.describe.configure({ timeout: 120_000 });
  const beads = useBeadCleanup(WORKSPACE_ROOT);

  test('measures real click→feedback latency for save and delete', async ({ page, request }) => {
    const id = await openFresh(page, request, beads, 'timing');

    // --- Save ---
    await installMarks(page, 'bead-editor-save');
    await page.getByTestId('bead-editor-title').fill(`lo-6fx0 timing edited ${Date.now()}`);
    await page.getByTestId('bead-editor-save').click();
    await expect
      .poll(
        async () => {
          const m = await readMarks(page);
          return m.idle != null && m.toast != null;
        },
        { timeout: 30_000 },
      )
      .toBe(true);
    const s = await readMarks(page);
    const saveToast = Math.round(s.toast - s.click);
    const saveIdle = Math.round(s.idle - s.click);
    const savePending = Math.round(s.saving - s.click);
    console.log(
      `[lo-6fx0] save: pending ${savePending}ms, toast ${saveToast}ms, button idle ${saveIdle}ms`,
    );
    test.info().annotations.push({
      type: 'timing',
      description: `save pending=${savePending}ms toast=${saveToast}ms idle=${saveIdle}ms`,
    });
    // Feedback (pending state) is immediate.
    expect(savePending).toBeLessThan(300);
    // The button frees up with the toast, not a refetch later.
    expect(Math.abs(saveIdle - saveToast)).toBeLessThan(300);

    // --- Delete (clean form after save) ---
    await installMarks(page, 'bead-editor-delete-confirm-btn');
    await page.getByTestId('bead-editor-delete').click();
    await page.getByTestId('bead-editor-delete-confirm-btn').click();
    await expect
      .poll(async () => (await readMarks(page)).closed != null, { timeout: 30_000 })
      .toBe(true);
    const d = await readMarks(page);
    const deleteClose = Math.round(d.closed - d.click);
    console.log(`[lo-6fx0] delete: editor closed ${deleteClose}ms after confirm`);
    test.info().annotations.push({ type: 'timing', description: `delete close=${deleteClose}ms` });
    expect(deleteClose).toBeLessThan(300);

    // The delete still lands server-side.
    await expect
      .poll(async () => (await request.get(`${API}/api/issues/${id}`)).status(), {
        timeout: 30_000,
      })
      .not.toBe(200);
  });

  test('Save button and toast do not wait for the post-save refetch', async ({ page, request }) => {
    const id = await openFresh(page, request, beads, 'save-refetch');

    let putDone = false;
    let heldGetReleased = false;
    await page.route(beadUrl(id), async (route: Route) => {
      const method = route.request().method();
      if (method === 'PUT') {
        const resp = await route.fetch();
        putDone = true;
        await route.fulfill({ response: resp });
        return;
      }
      if (method === 'GET' && putDone) {
        await sleep(8_000);
        heldGetReleased = true;
      }
      await route.continue().catch(() => {});
    });

    const edited = `lo-6fx0 save edited ${Date.now()}`;
    await page.getByTestId('bead-editor-title').fill(edited);
    await page.getByTestId('bead-editor-save').click();

    await expect(page.getByTestId('bead-editor-toast')).toHaveText(`Saved ${id}`, {
      timeout: 15_000,
    });
    await expect(page.getByTestId('bead-editor-save')).toHaveText('Save', { timeout: 1_000 });
    // Both happened while the refetch was still being held.
    expect(heldGetReleased).toBe(false);
    await expect(page.getByTestId('bead-editor-title')).toHaveValue(edited);

    // Durable server-side already.
    const bead = (await (await request.get(`${API}/api/issues/${id}`)).json()) as {
      title: string;
    };
    expect(bead.title).toBe(edited);
    await page.unrouteAll({ behavior: 'ignoreErrors' });
  });

  test('a failed save shows an error and keeps the edits', async ({ page, request }) => {
    const id = await openFresh(page, request, beads, 'save-fail');

    await page.route(beadUrl(id), async (route: Route) => {
      if (route.request().method() === 'PUT') {
        await route.fulfill({
          status: 500,
          contentType: 'application/json',
          body: JSON.stringify({ error: 'lo-6fx0 simulated save failure' }),
        });
        return;
      }
      await route.continue();
    });

    const edited = `lo-6fx0 unsaved edit ${Date.now()}`;
    await page.getByTestId('bead-editor-title').fill(edited);
    await page.getByTestId('bead-editor-save').click();

    await expect(page.getByTestId('bead-editor-error-banner')).toContainText(
      'lo-6fx0 simulated save failure',
      { timeout: 5_000 },
    );
    await expect(page.getByTestId('bead-editor-save')).toHaveText('Save');
    await expect(page.getByTestId('bead-editor-title')).toHaveValue(edited);
    await expect(page.getByTestId('bead-editor-toast')).toHaveCount(0);
    await page.unrouteAll({ behavior: 'ignoreErrors' });
  });

  test('delete closes the editor before the DELETE commit lands', async ({ page, request }) => {
    const id = await openFresh(page, request, beads, 'delete-slow');

    let deleteReleased = false;
    await page.route(beadUrl(id), async (route: Route) => {
      if (route.request().method() === 'DELETE') {
        await sleep(5_000);
        deleteReleased = true;
      }
      await route.continue().catch(() => {});
    });

    await page.getByTestId('bead-editor-delete').click();
    const t0 = Date.now();
    await page.getByTestId('bead-editor-delete-confirm-btn').click();
    await expect(page.getByTestId('bead-editor')).toHaveCount(0, { timeout: 1_000 });
    const closeMs = Date.now() - t0;
    console.log(`[lo-6fx0] delete (DELETE held 5s): editor closed ${closeMs}ms after confirm`);
    expect(deleteReleased).toBe(false);

    // The held DELETE is then released and lands.
    await expect
      .poll(async () => (await request.get(`${API}/api/issues/${id}`)).status(), {
        timeout: 30_000,
      })
      .not.toBe(200);
    await page.unrouteAll({ behavior: 'ignoreErrors' });
  });

  test('a failed delete reopens the bead with a visible error', async ({ page, request }) => {
    const id = await openFresh(page, request, beads, 'delete-fail');

    await page.route(beadUrl(id), async (route: Route) => {
      if (route.request().method() === 'DELETE') {
        await sleep(500);
        await route.fulfill({
          status: 500,
          contentType: 'application/json',
          body: JSON.stringify({ error: 'lo-6fx0 simulated delete failure' }),
        });
        return;
      }
      await route.continue();
    });

    await page.getByTestId('bead-editor-delete').click();
    await page.getByTestId('bead-editor-delete-confirm-btn').click();

    const errToast = page.getByTestId('bead-delete-error-toast');
    await expect(errToast).toBeVisible({ timeout: 5_000 });
    await expect(errToast).toContainText('lo-6fx0 simulated delete failure');
    await expect(errToast).toContainText(id);
    // Reconciled: the bead is back in the editor, and it still exists.
    await expect(page.getByTestId('bead-editor-title')).toHaveValue(/lo-6fx0 delete-fail/, {
      timeout: 15_000,
    });
    const resp = await request.get(`${API}/api/issues/${id}`);
    expect(resp.status()).toBe(200);
    await page.unrouteAll({ behavior: 'ignoreErrors' });
  });

  test('delete with unsaved edits waits, and a failure keeps the edits', async ({
    page,
    request,
  }) => {
    const id = await openFresh(page, request, beads, 'delete-dirty');

    await page.route(beadUrl(id), async (route: Route) => {
      if (route.request().method() === 'DELETE') {
        await sleep(1_500);
        await route.fulfill({
          status: 500,
          contentType: 'application/json',
          body: JSON.stringify({ error: 'lo-6fx0 simulated dirty delete failure' }),
        });
        return;
      }
      await route.continue();
    });

    const edited = `lo-6fx0 dirty edit ${Date.now()}`;
    await page.getByTestId('bead-editor-title').fill(edited);
    await page.getByTestId('bead-editor-delete').click();
    await page.getByTestId('bead-editor-delete-confirm-btn').click();

    // Pending feedback is immediate, and the editor stays put.
    await expect(page.getByTestId('bead-editor-delete-confirm-btn')).toHaveText('Deleting...', {
      timeout: 300,
    });
    await expect(page.getByTestId('bead-editor-error-banner')).toContainText(
      'lo-6fx0 simulated dirty delete failure',
      { timeout: 5_000 },
    );
    await expect(page.getByTestId('bead-editor')).toBeVisible();
    await expect(page.getByTestId('bead-editor-title')).toHaveValue(edited);
    const resp = await request.get(`${API}/api/issues/${id}`);
    expect(resp.status()).toBe(200);
    await page.unrouteAll({ behavior: 'ignoreErrors' });
  });
});
