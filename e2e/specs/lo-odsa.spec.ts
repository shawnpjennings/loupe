import { test, expect } from '../fixtures';
import type { Page } from '@playwright/test';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { bdDeleteTestBead } from '../helpers/bd-helpers';
import { openBeadEditor } from '../helpers/open-bead-editor';
import { waitForBeadRow } from '../helpers/wait-for-bead';
import { UploadedImageTracker } from '../helpers/uploaded-image-tracker';
import { TEST_WORKSPACE } from '../helpers/test-workspace';

/**
 * lo-odsa — the lo-awi upload test saved e2e/fixtures/test-screenshot.png into
 * the real repo's docs/ticket_images/ and never removed it. Uploads are now
 * tracked by the exact path POST /api/images returns and only that file is
 * removed: no glob, never a pre-existing or git-tracked file.
 */
// The suite's own workspace, never the repo's .beads (lo-od5g).
const WORKSPACE_ROOT = TEST_WORKSPACE;
const SHOTS = 'docs/ticket_images';
const API = `http://127.0.0.1:${Number(process.env.PORT || 3002)}`;
const FIXTURE = join(__dirname, '..', 'fixtures', 'test-screenshot.png');
const createdBeadIds: string[] = [];
// Files THIS spec put in place on purpose (sentinels); removed by exact path.
const sentinels: string[] = [];

function untrackedUnder(dir: string): string[] {
  const out = execFileSync('git', ['status', '--porcelain', '--untracked-files=all', '--', dir], {
    cwd: WORKSPACE_ROOT,
    encoding: 'utf-8',
  });
  return out
    .split('\n')
    .filter((l) => l.startsWith('?? '))
    .map((l) => l.slice(3))
    .sort();
}

async function uploadInEditor(page: Page): Promise<string> {
  const res = await fetch(`${API}/api/issues`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ title: `lo-odsa upload ${Date.now()}`, type: 'bug', priority: 4 }),
  });
  const { id } = (await res.json()) as { id?: string };
  if (!id) throw new Error('lo-odsa: test bead create failed');
  createdBeadIds.push(id);

  await page.goto('/');
  await waitForBeadRow(page, id);
  await openBeadEditor(page, id);

  const shots = page.locator(
    '[data-testid^="bead-editor-screenshot-"]:not([data-testid*="remove"])',
  );
  const before = await shots.count();
  const uploadBtn = page.getByRole('button', { name: '+ Upload Screenshot' });
  await expect(uploadBtn).toBeVisible({ timeout: 15_000 });

  const saved = page.waitForResponse(
    (r) => r.request().method() === 'POST' && new URL(r.url()).pathname.endsWith('/api/images'),
  );
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), uploadBtn.click()]);
  await chooser.setFiles(FIXTURE);
  const body = (await (await saved).json()) as { path: string };
  await expect(shots.nth(before)).toBeVisible({ timeout: 15_000 });
  return body.path;
}

test.describe('lo-odsa: upload specs remove exactly the file they created', () => {
  test.describe.configure({ timeout: 120_000 });

  test.afterAll(async () => {
    for (const p of sentinels.splice(0)) {
      const abs = join(WORKSPACE_ROOT, p);
      if (existsSync(abs)) unlinkSync(abs);
    }
    for (const id of createdBeadIds) await bdDeleteTestBead(id, WORKSPACE_ROOT);
  });

  test('the lo-awi upload flow leaves no new file in docs/ticket_images', async ({ page }) => {
    const tracker = new UploadedImageTracker(WORKSPACE_ROOT);
    tracker.attach(page);
    const dirBefore = tracker.listDir();
    const untrackedBefore = untrackedUnder(SHOTS);

    try {
      const savedPath = await uploadInEditor(page);
      // The upload really wrote a new file — otherwise this test proves nothing.
      expect(savedPath.startsWith(`${SHOTS}/`)).toBe(true);
      expect(existsSync(join(WORKSPACE_ROOT, savedPath))).toBe(true);
      expect(dirBefore).not.toContain(savedPath.slice(SHOTS.length + 1));

      const { removed } = await tracker.cleanup();
      expect(removed).toEqual([savedPath]);
    } finally {
      await tracker.cleanup();
    }

    expect(tracker.listDir()).toEqual(dirBefore);
    expect(untrackedUnder(SHOTS)).toEqual(untrackedBefore);
  });

  test('a same-named file already on disk survives; only the de-duplicated upload is removed', async ({
    page,
  }) => {
    // Put a file at the fixture's natural name first, so the server must save
    // the upload as test-screenshot-N.png. A name-based cleanup would delete
    // the wrong file here. Only created if absent — never adopt a real file.
    const natural = `${SHOTS}/test-screenshot.png`;
    const naturalAbs = join(WORKSPACE_ROOT, natural);
    if (!existsSync(naturalAbs)) {
      writeFileSync(naturalAbs, readFileSync(FIXTURE));
      sentinels.push(natural);
    }
    const naturalBytes = readFileSync(naturalAbs);

    const tracker = new UploadedImageTracker(WORKSPACE_ROOT);
    tracker.attach(page);
    const dirBefore = tracker.listDir();
    try {
      const savedPath = await uploadInEditor(page);
      expect(savedPath).not.toBe(natural);
      expect(savedPath).toMatch(/^docs\/ticket_images\/test-screenshot-\d+\.png$/);

      const { removed } = await tracker.cleanup();
      expect(removed).toEqual([savedPath]);
      expect(existsSync(join(WORKSPACE_ROOT, savedPath))).toBe(false);
    } finally {
      await tracker.cleanup();
    }
    expect(existsSync(naturalAbs)).toBe(true);
    expect(readFileSync(naturalAbs).equals(naturalBytes)).toBe(true);
    expect(tracker.listDir()).toEqual(dirBefore);
  });

  test('cleanup refuses pre-existing and git-tracked files even if they were recorded', async () => {
    const preexisting = `${SHOTS}/lo-odsa-preexisting-${Date.now()}.png`;
    writeFileSync(join(WORKSPACE_ROOT, preexisting), 'lo-odsa sentinel');
    sentinels.push(preexisting);

    const tracked = execFileSync('git', ['ls-files', '--', SHOTS], {
      cwd: WORKSPACE_ROOT,
      encoding: 'utf-8',
    })
      .split('\n')
      .find((l) => l.endsWith('.png'));
    expect(tracked, 'need one tracked screenshot to prove the guard').toBeTruthy();

    const tracker = new UploadedImageTracker(WORKSPACE_ROOT);
    tracker.record(preexisting);
    tracker.record(tracked as string);
    const { removed, skipped } = await tracker.cleanup();

    expect(removed).toEqual([]);
    expect(skipped.map((s) => s.path).sort()).toEqual([preexisting, tracked].sort());
    expect(existsSync(join(WORKSPACE_ROOT, preexisting))).toBe(true);
    expect(existsSync(join(WORKSPACE_ROOT, tracked as string))).toBe(true);
  });
});
