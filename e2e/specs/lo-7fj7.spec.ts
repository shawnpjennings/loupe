import { test, expect } from '../fixtures';
import { execFileSync } from 'node:child_process';
import { readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { REPO_ROOT } from '../helpers/tracker-bd';

/**
 * lo-7fj7 — the root .gitignore's `config.yaml` rule also ignored the public demo seed's
 * docs/demo-seed/public/beads/config.yaml, so it lived only on one machine's disk and a
 * clone (or the fresh public repo, built from git) had no seed config. Every file in the
 * package must be tracked; Loupe's own root config.yaml stays ignored.
 */
const PKG = join(REPO_ROOT, 'docs', 'demo-seed', 'public');

function filesUnder(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    return statSync(p).isDirectory() ? filesUnder(p) : [relative(REPO_ROOT, p)];
  });
}

test.describe('The demo seed package is fully in git [lo-7fj7]', () => {
  test('every file under docs/demo-seed/public is tracked, config.yaml included', () => {
    const tracked = execFileSync('git', ['ls-files', '--', 'docs/demo-seed/public'], {
      cwd: REPO_ROOT,
      encoding: 'utf-8',
    })
      .split('\n')
      .filter(Boolean)
      .sort();
    expect(tracked).toContain('docs/demo-seed/public/beads/config.yaml');
    expect(tracked).toEqual(filesUnder(PKG).sort());
  });

  test("Loupe's own root config.yaml is still ignored", () => {
    const out = execFileSync('git', ['check-ignore', '-v', 'config.yaml'], {
      cwd: REPO_ROOT,
      encoding: 'utf-8',
    });
    expect(out).toContain('config.yaml');
  });
});
