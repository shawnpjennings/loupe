import { test, expect } from '../fixtures';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

/**
 * lo-vvqz — the stranger test (2026-11-27) hit README links to docs/redesign/
 * (gone), a BEADS link to github.com/herbcaudill/beads (404; bd is
 * gastownhall/beads, formerly steveyegge/beads), a production example on the
 * dev API's port, and no word on the git hooks npm install sets up.
 * External links were checked by hand on 2026-11-27 (both 200); this spec
 * guards the repo-relative ones on every run.
 */
const ROOT = join(__dirname, '..', '..');
const README = readFileSync(join(ROOT, 'README.md'), 'utf-8');

/** Markdown links and images whose target is a path in this repo. */
function relativeTargets(md: string): string[] {
  const targets: string[] = [];
  for (const m of md.matchAll(/!?\[[^\]]*\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g)) {
    const t = m[1];
    if (/^(https?:|mailto:|#)/.test(t)) continue;
    targets.push(t.split('#')[0]);
  }
  return targets;
}

test.describe('README links resolve and say what newcomers need [lo-vvqz]', () => {
  test('every repo-relative link and image in README.md exists', () => {
    const targets = relativeTargets(README);
    expect(targets.length).toBeGreaterThan(0);
    const missing = targets.filter((t) => !existsSync(join(dirname(join(ROOT, 'README.md')), t)));
    expect(missing).toEqual([]);
  });

  test('names one BEADS repo, and not the dead one', () => {
    expect(README).not.toContain('github.com/herbcaudill/beads)');
    expect(README).toContain('https://github.com/gastownhall/beads');
  });

  test('production examples do not reuse the dev ports', () => {
    const prod = README.split('### Run in production')[1]?.split('\n## ')[0] ?? '';
    expect(prod).not.toMatch(/--port (3002|5176)\b/);
  });

  test('mentions the git hooks npm install sets up', () => {
    expect(README).toMatch(/npm install[^\n]*\n*[^\n]*husky|husky[^\n]*prepare/i);
  });
});
