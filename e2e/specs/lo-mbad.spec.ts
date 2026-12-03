import { test, expect } from '../fixtures';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';

/**
 * lo-mbad — a fresh npm install reported 36 vulnerabilities (5 critical, 15 high).
 * npm audit fix brought it to 7, all dev/test tooling except one moderate (qs);
 * the vite/vitest majors are lo-j7n4. This guards the part users run: production
 * dependencies must have no high or critical finding. Needs the npm registry.
 */
const ROOT = join(__dirname, '..', '..');

test('production dependencies have no high or critical npm audit findings [lo-mbad]', () => {
  const r = spawnSync('npm', ['audit', '--omit=dev', '--json'], {
    cwd: ROOT,
    encoding: 'utf-8',
    timeout: 120_000,
  });
  const report = JSON.parse(r.stdout) as {
    metadata?: { vulnerabilities?: Record<string, number> };
    error?: unknown;
  };
  expect(report.error, 'npm audit could not reach the registry').toBeUndefined();
  const counts = report.metadata?.vulnerabilities ?? {};
  expect(counts.critical ?? 0).toBe(0);
  expect(counts.high ?? 0).toBe(0);
});
