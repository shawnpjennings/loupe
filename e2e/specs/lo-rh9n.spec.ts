import { test, expect } from '../fixtures';
import { join } from 'node:path';
import { existsSync, readdirSync, readFileSync } from 'node:fs';

/**
 * lo-rh9n — going-public hygiene sweep. The history wipe erases commits, not
 * the working tree, so session debris would ride into the fresh first public
 * commit. This pins the swept state: no root debris pngs, no CLAUDE.md
 * backups, no export test artifacts, and local MCP client config is
 * gitignored.
 */
const ROOT = join(__dirname, '..', '..');

test.describe('Going-public hygiene sweep [lo-rh9n]', () => {
  test('repo tree contains no session debris', async () => {
    // No stray .png at repo root (lo-98fe-fixed.png, stage2-current.png, ...)
    const rootPngs = readdirSync(ROOT).filter((f) => f.endsWith('.png'));
    expect(rootPngs).toEqual([]);

    // No CLAUDE.md backups
    const backups = readdirSync(ROOT).filter((f) => f.startsWith('CLAUDE.md.backup'));
    expect(backups).toEqual([]);

    // No export test artifacts (exports/ itself is gitignored but stays clean)
    const exportsDir = join(ROOT, 'exports');
    if (existsSync(exportsDir)) {
      const testArtifacts = readdirSync(exportsDir).filter(
        (f) => f.includes('export-test-bead') || f.includes('phase5-export-theme-test'),
      );
      expect(testArtifacts).toEqual([]);
    }

    // The e2e fixture duplicate is gone from the user screenshot dir
    expect(existsSync(join(ROOT, 'docs', 'ticket_images', 'test-screenshot.png'))).toBe(false);
  });

  test('local MCP client config is gitignored', async () => {
    const gitignore = readFileSync(join(ROOT, '.gitignore'), 'utf8');
    expect(gitignore).toMatch(/^\.mcp\.json$/m);
    expect(gitignore).toMatch(/^\.cursor\/$/m);
    // Pre-existing exclusions the wipe relies on stay in place.
    for (const entry of ['exports/', 'archive/', 'mockups/', 'config.yaml', 'CLAUDE.md.backup-*']) {
      expect(gitignore).toContain(entry);
    }
  });

  test('the app still boots after the sweep', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByTestId('app-chrome')).toBeVisible({ timeout: 20000 });
  });
});
