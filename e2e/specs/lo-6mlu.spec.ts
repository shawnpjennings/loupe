import { test, expect } from '../fixtures';
import type { Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { useBeadCleanup, createTrackedBead } from '../helpers/bead-cleanup';
import { cleanupScreenshots } from '../helpers/bd-helpers';
import { TEST_WORKSPACE } from '../helpers/test-workspace';

const FIXTURE = join(__dirname, '..', 'fixtures', 'test-screenshot.png');
/** Uploads in this spec use this prefix so afterAll removes exactly these files. */
const FILE_PREFIX = 'lo-6mlu-shot-';

/**
 * lo-6mlu — switching beads in the Detail panel left the previous bead's
 * fields on screen under the new bead's id until GET /api/issues/<B>
 * returned, with Save live, so a save in that window wrote bead A's fields
 * onto bead B. The editor now remounts per bead and holds its fields and
 * every write (Save, Ctrl+Enter, Duplicate, upload) until B has loaded.
 */
// The suite's own workspace, never the repo's .beads (lo-od5g).
const WORKSPACE_ROOT = TEST_WORKSPACE;
const SERVER_PORT = Number(process.env.PORT || 3002);
const BASE_URL = `http://localhost:${SERVER_PORT}`;

const A = {
  title: 'lo-6mlu bead A',
  description: 'MARKER-A-DESC body text',
  acceptance_criteria: '- [ ] MARKER-A-AC first check',
  labels: ['marker-a-label'],
  type: 'task',
  priority: 3,
};
const B = {
  title: 'lo-6mlu bead B',
  description: 'MARKER-B-DESC body text',
  acceptance_criteria: '- [ ] MARKER-B-AC first check',
  labels: ['marker-b-label'],
  type: 'task',
  priority: 3,
};

/** Every input/textarea value plus visible text inside the editor. */
async function editorContent(page: Page): Promise<string> {
  return page.getByTestId('bead-editor').evaluate((el) => {
    const values = Array.from(el.querySelectorAll('input, textarea')).map(
      (f) => (f as HTMLInputElement | HTMLTextAreaElement).value,
    );
    return [(el as HTMLElement).innerText, ...values].join('\n');
  });
}

/** Hold GET /api/issues/<id> until the returned release() is called. */
async function holdDetailGet(page: Page, id: string): Promise<() => void> {
  let release!: () => void;
  const held = new Promise<void>((r) => (release = r));
  await page.route(new RegExp(`/api/issues/${id}(\\?.*)?$`), async (route) => {
    if (route.request().method() === 'GET') await held;
    await route.fallback();
  });
  return release;
}

test.describe('Detail editor never shows or saves the previous bead while the next loads [lo-6mlu]', () => {
  const beads = useBeadCleanup(WORKSPACE_ROOT);
  test.afterAll(() => {
    cleanupScreenshots(WORKSPACE_ROOT, [FILE_PREFIX]);
  });

  test('loupe:select-bead from A to B with B held: no A fields, no writes', async ({
    page,
    request,
  }) => {
    const idA = await createTrackedBead(request, BASE_URL, A, beads);
    const idB = await createTrackedBead(request, BASE_URL, B, beads);

    const writesToB: string[] = [];
    page.on('request', (r) => {
      if (r.url().includes(`/api/issues/${idB}`) && r.method() !== 'GET') {
        writesToB.push(`${r.method()} ${r.url()}`);
      }
    });
    const creates: string[] = [];
    page.on('request', (r) => {
      if (r.method() === 'POST' && /\/api\/issues\/?$/.test(new URL(r.url()).pathname)) {
        creates.push(r.url());
      }
    });

    await page.goto('/');
    const rowA = page.getByTestId(`issue-${idA}`);
    await expect(rowA).toBeVisible({ timeout: 20000 });
    await rowA.click();
    const title = page.getByTestId('bead-editor-title');
    await expect(title).toHaveValue(A.title, { timeout: 15000 });
    await expect.poll(() => editorContent(page), { timeout: 15000 }).toContain('MARKER-A-AC');

    const release = await holdDetailGet(page, idB);
    try {
      // Parent-pill / Children-list path: no preview is passed.
      await page.evaluate(
        (id) => window.dispatchEvent(new CustomEvent('loupe:select-bead', { detail: { id } })),
        idB,
      );
      await expect(page.getByTestId('bead-editor-id')).toHaveText(idB, { timeout: 10000 });

      // Nothing of A is on screen under B's id.
      const during = await editorContent(page);
      for (const marker of [A.title, 'MARKER-A-DESC', 'MARKER-A-AC', 'marker-a-label']) {
        expect(during, `"${marker}" visible under ${idB}`).not.toContain(marker);
      }

      // No write path is live while B loads.
      await expect(page.getByTestId('bead-editor-fields')).toHaveAttribute('disabled', '');
      await expect(title).toBeDisabled();
      await expect(page.getByTestId('bead-editor-save')).toBeDisabled();
      await expect(page.getByTestId('bead-editor-duplicate')).toBeDisabled();
      await expect(page.getByTestId('bead-editor-upload-screenshot')).toBeDisabled();
      await page.keyboard.press('Control+Enter');
      await page.waitForTimeout(500);
      expect(writesToB).toEqual([]);
    } finally {
      release();
    }

    // B loads, and the form becomes B's and editable again.
    await expect(title).toHaveValue(B.title, { timeout: 15000 });
    await expect(title).toBeEnabled();
    await expect(page.getByTestId('bead-editor-save')).toBeEnabled();
    const after = await editorContent(page);
    expect(after).toContain('MARKER-B-AC');
    expect(after).not.toContain('MARKER-A-AC');
    expect(writesToB).toEqual([]);
    expect(creates).toEqual([]);

    // Server copy of B is untouched.
    const serverB = await (await request.get(`${BASE_URL}/api/issues/${idB}`)).json();
    expect(serverB.title).toBe(B.title);
    expect(serverB.acceptance_criteria).toContain('MARKER-B-AC');
    expect(serverB.labels).toEqual(['marker-b-label']);
  });

  test('row click with B held still shows the sidebar preview, read-only', async ({
    page,
    request,
  }) => {
    const idA = await createTrackedBead(request, BASE_URL, A, beads);
    const idB = await createTrackedBead(request, BASE_URL, B, beads);

    await page.goto('/');
    const rowA = page.getByTestId(`issue-${idA}`);
    await expect(rowA).toBeVisible({ timeout: 20000 });
    await rowA.click();
    const title = page.getByTestId('bead-editor-title');
    await expect(title).toHaveValue(A.title, { timeout: 15000 });

    const release = await holdDetailGet(page, idB);
    try {
      await page.getByTestId(`issue-${idB}`).click();
      await expect(page.getByTestId('bead-editor-id')).toHaveText(idB, { timeout: 10000 });
      // lo-cs1c behaviour kept: the preview title shows at once…
      await expect(title).toHaveValue(B.title);
      // …but A's description/AC/labels are gone and nothing is editable yet.
      const during = await editorContent(page);
      for (const marker of ['MARKER-A-DESC', 'MARKER-A-AC', 'marker-a-label']) {
        expect(during, `"${marker}" visible under ${idB}`).not.toContain(marker);
      }
      await expect(title).toBeDisabled();
      await expect(page.getByTestId('bead-editor-save')).toBeDisabled();
    } finally {
      release();
    }

    await expect(title).toBeEnabled({ timeout: 15000 });
    await expect.poll(() => editorContent(page), { timeout: 15000 }).toContain('MARKER-B-AC');
  });
  test("a screenshot picked while B loads waits, then attaches to B without losing B's description", async ({
    page,
    request,
  }) => {
    const idA = await createTrackedBead(request, BASE_URL, A, beads);
    const idB = await createTrackedBead(request, BASE_URL, B, beads);

    await page.goto('/');
    const rowA = page.getByTestId(`issue-${idA}`);
    await expect(rowA).toBeVisible({ timeout: 20000 });
    await rowA.click();
    await expect(page.getByTestId('bead-editor-title')).toHaveValue(A.title, { timeout: 15000 });

    const writesToB: string[] = [];
    page.on('request', (r) => {
      if (r.url().includes(`/api/issues/${idB}`) && r.method() !== 'GET')
        writesToB.push(r.method());
    });

    const release = await holdDetailGet(page, idB);
    const name = `${FILE_PREFIX}${Date.now()}.png`;
    try {
      await page.evaluate(
        (id) => window.dispatchEvent(new CustomEvent('loupe:select-bead', { detail: { id } })),
        idB,
      );
      await expect(page.getByTestId('bead-editor-id')).toHaveText(idB, { timeout: 10000 });
      await page.getByTestId('bead-editor-file-input').setInputFiles({
        name,
        mimeType: 'image/png',
        buffer: readFileSync(FIXTURE),
      });
      // Queued, not written: the button says so and nothing reaches B yet.
      await expect(page.getByTestId('bead-editor-upload-screenshot')).toHaveText('Uploading...');
      await page.waitForTimeout(500);
      expect(writesToB).toEqual([]);
    } finally {
      release();
    }

    // After B loads the queued screenshot attaches to B.
    await expect
      .poll(
        async () =>
          String((await (await request.get(`${BASE_URL}/api/issues/${idB}`)).json()).description),
        { timeout: 20000 },
      )
      .toContain(name);
    const serverB = await (await request.get(`${BASE_URL}/api/issues/${idB}`)).json();
    expect(serverB.description).toContain('MARKER-B-DESC');
    expect(serverB.description).not.toContain('MARKER-A-DESC');
    await expect(page.getByTestId('bead-editor-upload-screenshot')).toHaveText(
      '+ Upload Screenshot',
    );
  });
});
