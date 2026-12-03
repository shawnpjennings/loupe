import { test, expect } from '../fixtures';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { join } from 'node:path';

const execFileAsync = promisify(execFile);

/**
 * lo-8kb5 — AGENTS.md's quality gate is `npx tsc --noEmit && npx eslint .`, but
 * eslint exited non-zero on two unused bindings. Fixed (bindings removed, not
 * silenced) plus 3 unused eslint-disable directives. The app still boots.
 */
const ROOT = join(__dirname, '..', '..');
const API = `http://127.0.0.1:${process.env.PORT || 3002}`;

test('`npx eslint .` exits 0 from the repo root and the app still boots [lo-8kb5]', async ({
  page,
  request,
}) => {
  test.setTimeout(180_000);
  const { stdout } = await execFileAsync('npx', ['eslint', '.', '-f', 'json'], {
    cwd: ROOT,
    timeout: 170_000,
    maxBuffer: 32 * 1024 * 1024,
  }); // rejects on a non-zero exit
  const results = JSON.parse(stdout) as Array<{
    errorCount: number;
    messages: Array<{ ruleId: string | null }>;
  }>;
  expect(results.reduce((n, r) => n + r.errorCount, 0)).toBe(0);
  const unusedDirectives = results.flatMap((r) => r.messages).filter((m) => m.ruleId === null);
  expect(unusedDirectives).toEqual([]);

  expect((await request.get(`${API}/health`)).ok()).toBe(true);
  await page.goto('/');
  await expect(page.getByTestId('issue-form')).toBeVisible({ timeout: 30_000 });
});
