import { test, expect } from '../fixtures';
import type { Page } from '@playwright/test';
import { join } from 'node:path';
import { useBeadCleanup, createTrackedBead } from '../helpers/bead-cleanup';
import { waitForBeadRow } from '../helpers/wait-for-bead';
import { TEST_WORKSPACE } from '../helpers/test-workspace';

/**
 * lo-ka66 — the Detail panel shows a bead's notes, read-only.
 *
 * Notes are where agents record evidence, decisions and close notes, and the
 * API already served them, but BeadEditor had no notes view at all. The
 * section renders the raw text with newlines and markdown preserved, long
 * notes scroll inside a bounded box (with Expand to show all), and a bead with
 * no notes renders no notes block. Read-only on purpose: replacing notes has
 * destroyed data before (lo-uoxg).
 */
// The suite's own workspace, never the repo's .beads (lo-od5g).
const WORKSPACE_ROOT = TEST_WORKSPACE;
const SERVER_PORT = Number(process.env.PORT || 3002);
const API = `http://127.0.0.1:${SERVER_PORT}`;

const SHORT_NOTES = [
  '## Evidence',
  '- step one: `bd show` printed the row',
  '- step two:   indented   spacing kept',
  '',
  'ROOT CAUSE: missing notes view.',
].join('\n');

const LONG_NOTES = [
  'ROOT CAUSE: lo-ka66 long notes',
  ...Array.from({ length: 80 }, (_, i) => `line ${i + 1} — evidence entry ${i + 1}`),
  'LAST LINE: end of lo-ka66 notes',
].join('\n');

/** Open a bead and wait until its full detail (not just the sidebar preview) has loaded. */
async function openLoaded(page: Page, id: string): Promise<void> {
  await page.goto('/');
  await waitForBeadRow(page, id);
  const loaded = page.waitForResponse(
    (r) =>
      r.request().method() === 'GET' &&
      new URL(r.url()).pathname === `/api/issues/${encodeURIComponent(id)}` &&
      r.ok(),
    { timeout: 30_000 },
  );
  const row = page.getByTestId(`issue-${id}`);
  await row.scrollIntoViewIfNeeded();
  await row.click();
  await loaded;
  await expect(page.getByTestId('bead-editor')).toBeVisible();
  await expect(page.getByTestId('bead-editor-title')).not.toHaveValue('');
}

test.describe('lo-ka66 — Detail panel shows bead notes', () => {
  test.describe.configure({ timeout: 120_000 });
  const beads = useBeadCleanup(WORKSPACE_ROOT);

  test('multi-line markdown notes render in full with newlines preserved', async ({
    page,
    request,
  }) => {
    const id = await createTrackedBead(
      request,
      API,
      {
        title: `lo-ka66 notes ${Date.now()}`,
        type: 'task',
        priority: 4,
        description: 'lo-ka66 spec bead',
        notes: SHORT_NOTES,
      },
      beads,
    );
    // The API serves the notes we wrote.
    const served = (await (await request.get(`${API}/api/issues/${id}`)).json()) as {
      notes?: string;
    };
    expect(served.notes).toBe(SHORT_NOTES);

    await openLoaded(page, id);

    const section = page.getByTestId('bead-editor-notes');
    await expect(section).toBeVisible();
    const body = page.getByTestId('bead-editor-notes-body');
    // Exact text, including the markdown syntax and blank line.
    expect(await body.textContent()).toBe(SHORT_NOTES);
    // Rendered with whitespace/newlines preserved, not collapsed onto one line.
    const ws = await body.evaluate((el) => getComputedStyle(el).whiteSpace);
    expect(['pre', 'pre-wrap', 'pre-line', 'break-spaces']).toContain(ws);
    expect(await body.evaluate((el) => (el as HTMLElement).innerText)).toBe(SHORT_NOTES);
    const lineHeight = await body.evaluate((el) => parseFloat(getComputedStyle(el).lineHeight));
    const box = await body.boundingBox();
    expect(box).not.toBeNull();
    expect(box!.height).toBeGreaterThan(lineHeight * 4);

    // Read-only: no editable control inside the notes section.
    await expect(section.locator('textarea, input, [contenteditable="true"]')).toHaveCount(0);
    // Short notes fit, so there is nothing to expand.
    await expect(page.getByTestId('bead-editor-notes-toggle')).toHaveCount(0);
  });

  test('long notes scroll inside a bounded box and can be expanded in full', async ({
    page,
    request,
  }) => {
    const id = await createTrackedBead(
      request,
      API,
      {
        title: `lo-ka66 long notes ${Date.now()}`,
        type: 'task',
        priority: 4,
        description: 'lo-ka66 spec bead',
        notes: LONG_NOTES,
      },
      beads,
    );
    await openLoaded(page, id);

    const body = page.getByTestId('bead-editor-notes-body');
    await expect(body).toBeVisible();
    expect(await body.textContent()).toBe(LONG_NOTES);

    // Bounded and scrollable — not clipped.
    const metrics = await body.evaluate((el) => ({
      overflowY: getComputedStyle(el).overflowY,
      scrollHeight: el.scrollHeight,
      clientHeight: el.clientHeight,
    }));
    expect(['auto', 'scroll']).toContain(metrics.overflowY);
    expect(metrics.scrollHeight).toBeGreaterThan(metrics.clientHeight);
    const scrolled = await body.evaluate((el) => {
      el.scrollTop = el.scrollHeight;
      return el.scrollTop;
    });
    expect(scrolled).toBeGreaterThan(0);

    // Expand shows everything with no inner scroll; Collapse bounds it again.
    const toggle = page.getByTestId('bead-editor-notes-toggle');
    await expect(toggle).toHaveText(/expand/i);
    await toggle.click();
    await expect(toggle).toHaveText(/collapse/i);
    await expect
      .poll(() => body.evaluate((el) => el.scrollHeight - el.clientHeight))
      .toBeLessThanOrEqual(1);
    await toggle.click();
    await expect(toggle).toHaveText(/expand/i);
    await expect
      .poll(() => body.evaluate((el) => el.scrollHeight - el.clientHeight))
      .toBeGreaterThan(1);
  });

  test('a bead with no notes shows no notes block', async ({ page, request }) => {
    const id = await createTrackedBead(
      request,
      API,
      {
        title: `lo-ka66 no notes ${Date.now()}`,
        type: 'task',
        priority: 4,
        description: 'lo-ka66 spec bead without notes',
      },
      beads,
    );
    await openLoaded(page, id);
    // The editor is fully loaded (labels/AC rendered) and still no notes section.
    await expect(page.getByTestId('bead-editor-save')).toBeVisible();
    await expect(page.getByTestId('bead-editor-notes')).toHaveCount(0);
  });
});
