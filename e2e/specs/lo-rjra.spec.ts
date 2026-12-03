import { test, expect } from '../fixtures';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { altWsPath, setupAltWorkspace, teardownAltWorkspace } from '../helpers/alt-workspace';
import { ensureLoupeWorkspace } from '../helpers/ensure-loupe-workspace';
import { waitForBeadPut } from '../helpers/wait-for-bead-put';

/**
 * lo-rjra — saving a bead in the editor rewrote numbered acceptance criteria:
 * `1. [x] GET …` came back as `- [ ] 1. [x] GET …`. That numbered form is what
 * agents and tools often leave on closed beads, so any edit corrupted them. The
 * bead lives in a throwaway workspace; the whole workspace is removed after.
 */
const execFileAsync = promisify(execFile);
const API = `http://127.0.0.1:${Number(process.env.PORT || 3013)}`;

const STORED = [
  '- [x] CODE PASS — vitest 12/12',
  '- [x] BROWSER PASS — walked the editor',
  '1. [x] GET /api/thing returns 200',
  '2. [x] second numbered check',
  '3. Spec e2e/specs/lo-x.spec.ts covers the round trip',
].join('\n');

async function bdAc(id: string): Promise<string> {
  const { stdout } = await execFileAsync('bd', ['show', id, '--json'], {
    cwd: altWsPath(),
    timeout: 60_000,
  });
  const parsed = JSON.parse(stdout) as unknown;
  const row = (Array.isArray(parsed) ? parsed[0] : parsed) as { acceptance_criteria?: string };
  return row.acceptance_criteria ?? '';
}

test.describe('Saving a bead keeps numbered acceptance criteria as they were [lo-rjra]', () => {
  test.describe.configure({ timeout: 180_000 });
  let beadId = '';

  test.beforeAll(async () => {
    test.setTimeout(180_000);
    await setupAltWorkspace();
    // Created through Loupe's API with the alt workspace active, so the server's
    // issue cache is invalidated and the List shows it straight away.
    const sw = await fetch(`${API}/api/workspace/switch`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path: altWsPath() }),
      signal: AbortSignal.timeout(90_000),
    });
    expect(sw.status).toBe(200);
    const r = await fetch(`${API}/api/issues`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: 'lo-rjra numbered AC bead',
        type: 'task',
        priority: 2,
        acceptance_criteria: STORED,
      }),
      signal: AbortSignal.timeout(90_000),
    });
    expect(r.status, await r.clone().text()).toBeLessThan(300);
    const body = (await r.json()) as { id?: string; bead_id?: string };
    beadId = String(body.id ?? body.bead_id);
    expect(await bdAc(beadId)).toBe(STORED);
  });

  test.afterAll(async () => {
    await ensureLoupeWorkspace().catch(() => undefined);
    await teardownAltWorkspace();
  });

  test('add one AC line and Save: bd shows the old lines byte-identical plus the new one', async ({
    page,
  }) => {
    const sw = await fetch(`${API}/api/workspace/switch`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path: altWsPath() }),
      signal: AbortSignal.timeout(90_000),
    });
    expect(sw.status).toBe(200);
    try {
      await page.goto('/');
      const row = page.getByTestId(`issue-${beadId}`);
      await expect(row).toBeVisible({ timeout: 20_000 });
      await row.click();
      await expect(page.getByTestId('bead-editor-title')).toHaveValue('lo-rjra numbered AC bead', {
        timeout: 15_000,
      });

      // The numbered lines sit in the custom box as stored.
      const custom = page.getByTestId('ac-input-custom');
      await expect(custom).toHaveValue(
        '1. [x] GET /api/thing returns 200\n2. [x] second numbered check\n3. Spec e2e/specs/lo-x.spec.ts covers the round trip',
      );
      await custom.click();
      await custom.press('ControlOrMeta+End');
      await custom.pressSequentially('\nnew line added in Loupe');

      const put = waitForBeadPut(page, beadId);
      await page.getByTestId('bead-editor-save').click();
      expect((await put).status()).toBe(200);

      await expect
        .poll(() => bdAc(beadId), { timeout: 20_000 })
        .toBe(`${STORED}\n- [ ] new line added in Loupe`);

      // The editor shows the saved lines back, still numbered, after a reload.
      await page.reload();
      await page.getByTestId(`issue-${beadId}`).click();
      await expect(page.getByTestId('ac-input-custom')).toHaveValue(
        '1. [x] GET /api/thing returns 200\n2. [x] second numbered check\n3. Spec e2e/specs/lo-x.spec.ts covers the round trip\n- [ ] new line added in Loupe',
        { timeout: 15_000 },
      );
    } finally {
      await ensureLoupeWorkspace();
    }
  });
});
