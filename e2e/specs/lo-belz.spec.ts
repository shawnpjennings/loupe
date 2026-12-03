import { test, expect } from '../fixtures';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import type { Page } from '@playwright/test';
import { altWsPath, setupAltWorkspace, teardownAltWorkspace } from '../helpers/alt-workspace';
import { ensureLoupeWorkspace } from '../helpers/ensure-loupe-workspace';
import { waitForBeadPut } from '../helpers/wait-for-bead-put';

/**
 * lo-belz — epic children (robot-user test task 7):
 *  1. a bead typed into ADD CHILD BEADS showed as a chip, then was gone after
 *     reload: bd refused the parent-child link because Loupe's "New related
 *     bead" had already made a `related` link for the same pair;
 *  2. SELECT CHILDREN failed the same way, with a bare "Could not attach: <id>";
 *  3. removing a Related chip and saving left the link in place;
 *  4. + NEW CHILD asked "Unsaved changes to this epic" with nothing changed.
 * Everything happens in a throwaway workspace, removed afterwards.
 */
const execFileAsync = promisify(execFile);
const API = `http://127.0.0.1:${Number(process.env.PORT || 3013)}`;

async function create(body: Record<string, unknown>): Promise<string> {
  const r = await fetch(`${API}/api/issues`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ priority: 2, ...body }),
    signal: AbortSignal.timeout(90_000),
  });
  expect(r.status, await r.clone().text()).toBeLessThan(300);
  return String(((await r.json()) as { id: string }).id);
}

type Dep = { id: string; dependency_type: string };
async function deps(id: string): Promise<Dep[]> {
  const { stdout } = await execFileAsync('bd', ['show', id, '--json'], {
    cwd: altWsPath(),
    timeout: 60_000,
  });
  const parsed = JSON.parse(stdout) as unknown;
  const row = (Array.isArray(parsed) ? parsed[0] : parsed) as { dependencies?: Dep[] | null };
  return (row.dependencies ?? []).map((d) => ({ id: d.id, dependency_type: d.dependency_type }));
}

/** The page fixture puts loupe back before every test; switch to the throwaway one. */
async function useAlt(): Promise<void> {
  const sw = await fetch(`${API}/api/workspace/switch`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ path: altWsPath() }),
    signal: AbortSignal.timeout(90_000),
  });
  expect(sw.status).toBe(200);
}

async function openBead(page: Page, id: string): Promise<void> {
  const row = page.getByTestId(`issue-${id}`);
  await expect(row).toBeVisible({ timeout: 20_000 });
  await row.scrollIntoViewIfNeeded();
  await row.click();
  await expect(page.getByTestId('bead-editor-title')).not.toHaveValue('', { timeout: 15_000 });
}

test.describe('Epic children: add, attach a related bead, remove a related link [lo-belz]', () => {
  test.describe.configure({ timeout: 240_000, mode: 'serial' });
  let epic = '';
  let typedChild = ''; // related to the epic, then added by id
  let pickedChild = ''; // related to the epic, then attached with SELECT CHILDREN
  let other = '';
  let withRelated = ''; // has a related link to `other`, removed through the chip

  test.beforeAll(async () => {
    test.setTimeout(180_000);
    await setupAltWorkspace();
    const sw = await fetch(`${API}/api/workspace/switch`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path: altWsPath() }),
      signal: AbortSignal.timeout(90_000),
    });
    expect(sw.status).toBe(200);
    epic = await create({ title: 'belz epic', type: 'epic' });
    // What "New related bead" on the epic's success screen makes: child → epic, related.
    typedChild = await create({ title: 'belz typed child', type: 'task', related: [epic] });
    pickedChild = await create({ title: 'belz picked child', type: 'task', related: [epic] });
    other = await create({ title: 'belz other', type: 'task' });
    withRelated = await create({ title: 'belz has related', type: 'task', related: [other] });
    expect(await deps(typedChild)).toEqual([{ id: epic, dependency_type: 'related' }]);
    expect(await deps(withRelated)).toEqual([{ id: other, dependency_type: 'related' }]);
  });

  test.afterAll(async () => {
    await ensureLoupeWorkspace().catch(() => undefined);
    await teardownAltWorkspace();
  });

  test('a related bead typed into ADD CHILD BEADS is a child after Save + reload', async ({
    page,
  }) => {
    await useAlt();
    await page.goto('/');
    await openBead(page, epic);
    const input = page.getByTestId('child-beads');
    await input.fill(typedChild);
    await input.press('Enter');
    await expect(page.getByTestId(`child-bead-chip-${typedChild}`)).toBeVisible();

    const put = waitForBeadPut(page, epic);
    await page.getByTestId('bead-editor-save').click();
    expect((await put).status()).toBe(200);
    await expect(page.getByText(`Saved ${epic}`)).toBeVisible({ timeout: 20_000 });
    await expect(page.getByTestId('bead-editor-error')).toHaveCount(0);

    await expect
      .poll(() => deps(typedChild), { timeout: 20_000 })
      .toEqual([{ id: epic, dependency_type: 'parent-child' }]);

    await page.reload();
    await openBead(page, epic);
    await expect(page.getByTestId(`bead-editor-child-${typedChild}`)).toBeVisible({
      timeout: 20_000,
    });
  });

  test('SELECT CHILDREN attaches a bead that was related to the epic', async ({ page }) => {
    await useAlt();
    await page.goto('/');
    await openBead(page, epic);
    await page.getByTestId('select-brats').click();
    await expect(page.getByTestId('brat-picker')).toBeVisible();
    await page.getByTestId('brat-picker-search').fill('belz picked');
    await page.getByTestId(`brat-checkbox-${pickedChild}`).check();
    await page.getByTestId('brat-picker-confirm').click();
    await expect(page.getByTestId('brat-picker')).toHaveCount(0, { timeout: 30_000 });
    await expect(page.getByTestId('brat-picker-add-error')).toHaveCount(0);
    await expect(page.getByTestId(`bead-editor-child-${pickedChild}`)).toBeVisible({
      timeout: 20_000,
    });
    expect(await deps(pickedChild)).toEqual([{ id: epic, dependency_type: 'parent-child' }]);
  });

  test('+ NEW CHILD with no edits opens the new-bead form without an unsaved-changes prompt', async ({
    page,
  }) => {
    await useAlt();
    await page.goto('/');
    await openBead(page, epic);
    await page.getByTestId('create-brat').click();
    await expect(page.getByTestId('brat-nav-confirm')).toHaveCount(0);
    await expect(page.getByTestId('issue-form')).toBeVisible({ timeout: 15_000 });

    // After an edit and a Save, there is nothing unsaved either.
    await openBead(page, epic);
    const title = page.getByTestId('bead-editor-title');
    await title.fill('belz epic (renamed)');
    await page.getByTestId('bead-editor-save').click();
    await expect(page.getByText(`Saved ${epic}`)).toBeVisible({ timeout: 20_000 });
    await page.getByTestId('create-brat').click();
    await expect(page.getByTestId('brat-nav-confirm')).toHaveCount(0);
    await expect(page.getByTestId('issue-form')).toBeVisible({ timeout: 15_000 });

    // A real unsaved edit still asks.
    await openBead(page, epic);
    await page.getByTestId('bead-editor-title').fill('belz epic (unsaved)');
    await page.getByTestId('create-brat').click();
    await expect(page.getByTestId('brat-nav-confirm')).toBeVisible();
  });

  test('removing a Related chip and saving removes the link', async ({ page }) => {
    await useAlt();
    await page.goto('/');
    await openBead(page, withRelated);
    await expect(page.getByTestId(`bead-chip-${other}`)).toBeVisible({ timeout: 15_000 });
    await page.getByTestId(`remove-bead-${other}`).click();
    await expect(page.getByTestId(`bead-chip-${other}`)).toHaveCount(0);
    const put = waitForBeadPut(page, withRelated);
    await page.getByTestId('bead-editor-save').click();
    expect((await put).status()).toBe(200);
    await expect.poll(() => deps(withRelated), { timeout: 20_000 }).toEqual([]);

    await page.reload();
    await openBead(page, withRelated);
    await expect(page.getByTestId(`bead-chip-${other}`)).toHaveCount(0);
  });
});
