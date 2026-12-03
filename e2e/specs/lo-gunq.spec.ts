import { test, expect } from '../fixtures';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * lo-gunq — stranger test run 2 (2026-11-27) got running from the README, but
 * noted gaps: the maintainer-only demo-GIF block came first, no port hint next
 * to `npm run dev`, the demo's name didn't match the workspace menu, "four-panel"
 * didn't match the default, prefilled acceptance criteria and per-user state were
 * unmentioned, and there was no bd install command.
 */
const README = readFileSync(join(__dirname, '..', '..', 'README.md'), 'utf-8');

test.describe('README second pass for newcomers [lo-gunq]', () => {
  test('the first shell block a reader meets is installation, not the maintainer GIF step', () => {
    const firstBlock = README.split('```bash')[1] ?? '';
    expect(firstBlock).not.toContain('demo:gif');
    expect(README.indexOf('### Regenerate the demo GIF')).toBeGreaterThan(
      README.indexOf('## Installation'),
    );
  });

  test('says how to install bd, what to do when ports are taken, and where settings live', () => {
    expect(README).toContain('brew install beads');
    expect(README).toContain('npm install -g @beads/bd');
    expect(README).toMatch(/already in use[\s\S]{0,200}LOUPE_CLIENT_PORT/);
    expect(README).toContain('~/.loupe/');
    expect(README).toContain('LOUPE_HOME');
  });

  test('describes the demo and the layout as a newcomer sees them', () => {
    expect(README).not.toMatch(/four-panel/i);
    expect(README).toMatch(/List, Detail and Canvas by default/);
    expect(README).toMatch(/shown by its folder name/);
    expect(README).toMatch(/acceptance-criteria checks filled in/);
    expect(README).not.toContain('save to form');
  });
});
