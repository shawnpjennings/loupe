import { test, expect } from '../fixtures';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * lo-mdyf — GHSA-ghv9-86vm-4v8m (cross-spawn < 7.1.0, command injection on Windows when
 * spawning batch files) was published after full run 15 and turned the lo-j7n4 audit spec
 * red with no code change. Loupe's only copy came in under eslint (dev). The lockfile now
 * resolves cross-spawn 7.1.x, inside eslint's ^7.0.6 range. Needs the npm registry for the
 * audit half. Read-only: nothing to clean up.
 */
const ROOT = join(__dirname, '..', '..');

test.describe('cross-spawn is past the Windows command-injection advisory [lo-mdyf]', () => {
  test('the installed and locked cross-spawn are >= 7.1.0', () => {
    const installed = JSON.parse(
      readFileSync(join(ROOT, 'node_modules/cross-spawn/package.json'), 'utf-8'),
    ) as { version: string };
    const lock = JSON.parse(readFileSync(join(ROOT, 'package-lock.json'), 'utf-8')) as {
      packages: Record<string, { version?: string }>;
    };
    for (const version of [installed.version, lock.packages['node_modules/cross-spawn']?.version]) {
      const [major, minor] = (version ?? '0.0.0').split('.').map(Number);
      expect(major > 7 || (major === 7 && minor >= 1), `cross-spawn ${version}`).toBe(true);
    }
  });

  test('npm audit at the repo root lists no cross-spawn finding and no critical/high', () => {
    const r = spawnSync('npm', ['audit', '--json'], {
      cwd: ROOT,
      encoding: 'utf-8',
      timeout: 120_000,
    });
    const report = JSON.parse(r.stdout) as {
      metadata?: { vulnerabilities?: Record<string, number> };
      vulnerabilities?: Record<string, unknown>;
      error?: unknown;
    };
    expect(report.error, 'npm audit could not reach the registry').toBeUndefined();
    expect(Object.keys(report.vulnerabilities ?? {})).not.toContain('cross-spawn');
    expect(report.metadata?.vulnerabilities?.critical ?? 0).toBe(0);
    expect(report.metadata?.vulnerabilities?.high ?? 0).toBe(0);
  });
});
