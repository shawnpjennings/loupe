import { test, expect } from '../fixtures';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * lo-j7n4 — after lo-mbad, the remaining critical/high findings were dev tooling:
 * vitest 2 (Vitest UI file access, tinypool) and vite 5 (dev-server path traversal,
 * launch-editor). vite 8 + vitest 5 clear them. This guards ALL dependencies (dev
 * included) of the app and of the e2e package. Needs the npm registry.
 */
const ROOT = join(__dirname, '..', '..');
const E2E = join(__dirname, '..');

function audit(cwd: string): Record<string, number> {
  const r = spawnSync('npm', ['audit', '--json'], { cwd, encoding: 'utf-8', timeout: 120_000 });
  const report = JSON.parse(r.stdout) as {
    metadata?: { vulnerabilities?: Record<string, number> };
    error?: unknown;
  };
  expect(report.error, `npm audit in ${cwd} could not reach the registry`).toBeUndefined();
  return report.metadata?.vulnerabilities ?? {};
}

test.describe('npm audit: no critical or high findings anywhere [lo-j7n4]', () => {
  test('app (all dependencies, dev included)', () => {
    const counts = audit(ROOT);
    expect(counts.critical ?? 0).toBe(0);
    expect(counts.high ?? 0).toBe(0);
  });

  test('e2e package', () => {
    const counts = audit(E2E);
    expect(counts.critical ?? 0).toBe(0);
    expect(counts.high ?? 0).toBe(0);
  });

  test('vite and vitest are on the current majors', () => {
    const client = JSON.parse(readFileSync(join(ROOT, 'client', 'package.json'), 'utf-8')) as {
      devDependencies: Record<string, string>;
    };
    expect(client.devDependencies.vite).toMatch(/^\^8\./);
    expect(client.devDependencies.vitest).toMatch(/^\^5\./);
  });
});
