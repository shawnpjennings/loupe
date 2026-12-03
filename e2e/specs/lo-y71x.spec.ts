import { test, expect } from '../fixtures';
import type { Page, Route } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { useBeadCleanup, createTrackedBead } from '../helpers/bead-cleanup';
import { cleanupScreenshots } from '../helpers/bd-helpers';
import { waitForBeadRow } from '../helpers/wait-for-bead';
import { openBeadEditor } from '../helpers/open-bead-editor';
import { TEST_WORKSPACE } from '../helpers/test-workspace';

/**
 * lo-y71x — BeadEditor screenshot add/remove responds once the write lands.
 *
 * persistImagesToDescription used to await PUT /api/issues/:id and then a
 * serialized GET before the upload settled, so "Uploading..." lingered for the
 * sum of both calls (1-12s under Dolt load). Same class as lo-6fx0 (Save).
 *
 * These tests hold requests open with page.route so "settles before the
 * refetch lands" is asserted, not inferred from timing. The PUT is held 4s
 * (per the AC); the follow-up GET is held much longer and must not be what the
 * UI waits for.
 */
// The suite's own workspace, never the repo's .beads (lo-od5g).
const WORKSPACE_ROOT = TEST_WORKSPACE;
const SERVER_PORT = Number(process.env.PORT || 3002);
const API = `http://127.0.0.1:${SERVER_PORT}`;
const FIXTURE = join(__dirname, '..', 'fixtures', 'test-screenshot.png');
/** Every upload in this spec is named with this prefix so afterAll removes exactly these files. */
const FILE_PREFIX = 'lo-y71x-shot-';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Route matcher for exactly /api/issues/<id> (not /api/issues/<id>/something). */
const beadUrl = (id: string) => new RegExp(`/api/issues/${id}(\\?.*)?$`);

async function createBead(
  request: import('@playwright/test').APIRequestContext,
  beads: string[],
  label: string,
): Promise<string> {
  return createTrackedBead(
    request,
    API,
    {
      title: `lo-y71x ${label} ${Date.now()}`,
      type: 'task',
      priority: 4,
      description: 'lo-y71x spec bead',
    },
    beads,
  );
}

async function openFresh(
  page: Page,
  request: import('@playwright/test').APIRequestContext,
  beads: string[],
  label: string,
): Promise<string> {
  const id = await createBead(request, beads, label);
  await page.goto('/');
  await waitForBeadRow(page, id);
  await openBeadEditor(page, id);
  // Wait for the bead's detail to load: an upload made before then is queued
  // (lo-6mlu), and these tests time the PUT/refetch of a direct upload.
  await expect(page.getByTestId('bead-editor-title')).toBeEnabled({ timeout: 20_000 });
  return id;
}

async function upload(page: Page): Promise<string> {
  const name = `${FILE_PREFIX}${Date.now()}.png`;
  await page.getByTestId('bead-editor-file-input').setInputFiles({
    name,
    mimeType: 'image/png',
    buffer: readFileSync(FIXTURE),
  });
  return name;
}

/** Resolves (with a wall-clock timestamp) the moment a deferred value is set. */
function deferred<T>(): { promise: Promise<T>; resolve: (v: T) => void } {
  let resolve!: (v: T) => void;
  const promise = new Promise<T>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}

test.describe('lo-y71x — screenshot persist responds when the write lands', () => {
  test.describe.configure({ timeout: 120_000 });
  const beads = useBeadCleanup(WORKSPACE_ROOT);
  test.afterAll(() => {
    cleanupScreenshots(WORKSPACE_ROOT, [FILE_PREFIX]);
  });

  test('upload shows as attached as soon as the PUT answers, while the refetch is held', async ({
    page,
    request,
  }) => {
    const id = await openFresh(page, request, beads, 'upload');

    const putAnswered = deferred<number>();
    let putDone = false;
    let heldGetReleased = false;
    await page.route(beadUrl(id), async (route: Route) => {
      const method = route.request().method();
      if (method === 'PUT') {
        await sleep(4_000); // AC: PUT held 4s
        const resp = await route.fetch();
        putDone = true;
        await route.fulfill({ response: resp });
        putAnswered.resolve(Date.now());
        return;
      }
      // Hold only the refetch that follows the answered PUT. (A GET issued
      // while the PUT is pending — e.g. the sidebar hover popout — is not it.)
      if (method === 'GET' && putDone) {
        await sleep(10_000);
        heldGetReleased = true;
      }
      await route.continue().catch(() => {});
    });

    const name = await upload(page);
    const uploadBtn = page.getByTestId('bead-editor-upload-screenshot');

    // While the PUT is held the editor says it is still working.
    await expect(uploadBtn).toHaveText('Uploading...', { timeout: 3_000 });
    await expect(page.getByTestId('bead-editor-screenshot-0')).toBeVisible();

    const answeredAt = await putAnswered.promise;
    // No extra wait after the PUT: the upload settles with the write, not the refetch.
    await expect(uploadBtn).toHaveText('+ Upload Screenshot', { timeout: 1_500 });
    await expect(page.getByTestId('bead-editor-toast')).toHaveText('Screenshot attached', {
      timeout: 1_500,
    });
    const settleMs = Date.now() - answeredAt;
    console.log(`[lo-y71x] upload settled ${settleMs}ms after the PUT answered`);
    test.info().annotations.push({ type: 'timing', description: `settle=${settleMs}ms` });
    expect(heldGetReleased).toBe(false);
    await expect(page.getByTestId('bead-editor-screenshot-0')).toHaveAttribute(
      'title',
      `Show ${name} on canvas`,
    );

    // The write is durable server-side already.
    const bead = (await (await request.get(`${API}/api/issues/${id}`)).json()) as {
      description: string;
    };
    expect(bead.description).toContain(`docs/ticket_images/${name}`);
    await page.unrouteAll({ behavior: 'ignoreErrors' });
  });

  test('a failed persist shows an error and keeps the local image list', async ({
    page,
    request,
  }) => {
    const id = await openFresh(page, request, beads, 'fail');

    await page.route(beadUrl(id), async (route: Route) => {
      if (route.request().method() === 'PUT') {
        await route.fulfill({
          status: 500,
          contentType: 'application/json',
          body: JSON.stringify({ error: 'lo-y71x simulated persist failure' }),
        });
        return;
      }
      await route.continue();
    });

    const name = await upload(page);
    await expect(page.getByTestId('bead-editor-error-banner')).toContainText(
      'lo-y71x simulated persist failure',
      { timeout: 10_000 },
    );
    await expect(page.getByTestId('bead-editor-upload-screenshot')).toHaveText(
      '+ Upload Screenshot',
    );
    await expect(page.getByTestId('bead-editor-screenshot-0')).toHaveAttribute(
      'title',
      `Show ${name} on canvas`,
    );
    await expect(page.getByTestId('bead-editor-toast')).toHaveCount(0);
    await page.unrouteAll({ behavior: 'ignoreErrors' });
  });

  test('a late refetch never undoes a removal made after it started', async ({ page, request }) => {
    const id = await openFresh(page, request, beads, 'remove-race');

    // Hold only the refetch that follows the FIRST PUT (the upload). The
    // removal's own PUT and refetch go straight through.
    let putsAnswered = 0;
    let holding = false;
    let firstGetReleased = false;
    const firstGetHeld = deferred<void>();
    await page.route(beadUrl(id), async (route: Route) => {
      const method = route.request().method();
      if (method === 'PUT') {
        const resp = await route.fetch();
        putsAnswered += 1;
        await route.fulfill({ response: resp });
        return;
      }
      if (method === 'GET' && putsAnswered === 1 && !holding && !firstGetReleased) {
        holding = true;
        firstGetHeld.resolve();
        await sleep(6_000);
        firstGetReleased = true;
      }
      await route.continue().catch(() => {});
    });

    await upload(page);
    const uploadBtn = page.getByTestId('bead-editor-upload-screenshot');
    await expect(uploadBtn).toHaveText('+ Upload Screenshot', { timeout: 15_000 });
    await firstGetHeld.promise;
    expect(firstGetReleased).toBe(false);

    // Remove it while the upload's refetch is still in flight.
    const chip = page.getByTestId('bead-editor-screenshot-0');
    await chip.hover();
    await page.getByTestId('bead-editor-screenshot-remove-0').click();
    await expect(page.getByTestId('bead-editor-screenshots')).toHaveCount(0);

    // Let the stale refetch land; it must not resurrect the removed image.
    await expect.poll(() => firstGetReleased, { timeout: 15_000 }).toBe(true);
    await page.waitForTimeout(500);
    await expect(page.getByTestId('bead-editor-screenshots')).toHaveCount(0);
    await page.unrouteAll({ behavior: 'ignoreErrors' });
  });

  test('a refetch that lands after switching beads is dropped', async ({ page, request }) => {
    const other = await createBead(request, beads, 'switch-target');
    const id = await openFresh(page, request, beads, 'switch-source');
    await waitForBeadRow(page, other);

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
      if (method === 'GET' && putDone && !heldGetReleased) {
        await sleep(6_000);
        heldGetReleased = true;
      }
      await route.continue().catch(() => {});
    });

    await upload(page);
    await expect(page.getByTestId('bead-editor-upload-screenshot')).toHaveText(
      '+ Upload Screenshot',
      { timeout: 15_000 },
    );
    expect(heldGetReleased).toBe(false);

    // Move to a bead with no screenshots before the held refetch lands. Wait for
    // its own detail load: until then the editor still shows the previous
    // bead's strip (lo-6mlu), which is not what this test is about.
    const otherLoaded = page.waitForResponse(
      (r) =>
        r.request().method() === 'GET' &&
        new URL(r.url()).pathname === `/api/issues/${encodeURIComponent(other)}` &&
        r.ok(),
      { timeout: 30_000 },
    );
    await openBeadEditor(page, other);
    await otherLoaded;
    await expect(page.getByTestId('bead-editor-id')).toHaveText(other);
    await expect(page.getByTestId('bead-editor-screenshots')).toHaveCount(0);

    await expect.poll(() => heldGetReleased, { timeout: 15_000 }).toBe(true);
    await page.waitForTimeout(500);
    await expect(page.getByTestId('bead-editor-id')).toHaveText(other);
    await expect(page.getByTestId('bead-editor-screenshots')).toHaveCount(0);
    await page.unrouteAll({ behavior: 'ignoreErrors' });
  });
});
