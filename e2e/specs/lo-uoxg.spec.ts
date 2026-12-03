import { test, expect } from '../fixtures';
import { bdDeleteTestBead } from '../helpers/bd-helpers';
import { TEST_WORKSPACE } from '../helpers/test-workspace';

/**
 * lo-uoxg — Table's "close with note" sent the note as `bd update --notes`,
 * which REPLACES a bead's notes (verified 2026-10-08 on a throwaway bead), so
 * closing a bead with a close note wiped its existing decision notes. The
 * UI now sends `append_notes` → `bd update --append-notes`.
 */
// The suite's own workspace, never the repo's .beads (lo-od5g).
const WORKSPACE_ROOT = TEST_WORKSPACE;
const SERVER_PORT = Number(process.env.PORT || 3002);
const BASE_URL = `http://localhost:${SERVER_PORT}`;
const PREFIX = 'lo-uoxg-notestest';
const EXISTING = 'DECISION (test): keep this note';
const CLOSE_NOTE = 'Closing note: closed by test';
const createdBeadIds: string[] = [];

async function getBead(id: string): Promise<{ status: string; notes?: string }> {
  return (await fetch(`${BASE_URL}/api/issues/${id}`)).json();
}

test.describe('Closing with a note keeps the existing notes [lo-uoxg]', () => {
  let beadId = '';

  test.beforeAll(async () => {
    const resp = await fetch(`${BASE_URL}/api/issues`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: `${PREFIX} A`, type: 'task', priority: 3, notes: EXISTING }),
    });
    beadId = (await resp.json()).id as string;
    if (!beadId) throw new Error('create failed');
    createdBeadIds.push(beadId);
    await expect.poll(async () => (await getBead(beadId)).notes ?? '').toContain(EXISTING);
  });

  test.afterAll(async () => {
    for (const id of createdBeadIds) await bdDeleteTestBead(id, WORKSPACE_ROOT);
  });

  test('Table bulk close with a note appends it; the earlier note survives', async ({ page }) => {
    await page.goto('/list');
    await expect(page.getByTestId('list-table')).toBeVisible({ timeout: 15000 });

    await page.getByTestId('list-search-input').fill(PREFIX);
    const rows = page.locator('[data-testid^="list-row-"]');
    await expect.poll(() => rows.count(), { timeout: 15000 }).toBe(1);
    await page.getByTestId('select-all').click();
    await expect(page.getByTestId('bulk-action-bar')).toContainText('1 selected');

    await page.getByTestId('bulk-close').click();
    await page.getByTestId('bulk-note-input').fill(CLOSE_NOTE);
    await page.getByTestId('bulk-close-confirm').click();

    await expect
      .poll(async () => (await getBead(beadId)).status, { timeout: 15000 })
      .toBe('closed');
    const notes = (await getBead(beadId)).notes ?? '';
    expect(notes).toContain(EXISTING);
    expect(notes).toContain(CLOSE_NOTE);
  });

  test('the update API still offers an explicit replace via notes', async ({ request }) => {
    const resp = await request.put(`${BASE_URL}/api/issues/${beadId}`, {
      data: { notes: 'replaced wholesale' },
    });
    expect(resp.ok()).toBeTruthy();
    await expect
      .poll(async () => (await getBead(beadId)).notes ?? '', { timeout: 10000 })
      .toBe('replaced wholesale');
  });
});
