import { test, expect } from '../fixtures';
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

/**
 * lo-pi0q — the README showed docs/demo.gif, an early concept mockup (a fake "NOIR"
 * shop, buttons the app doesn't have), and docs/demo.png was the same picture. SPJ:
 * "The current mockup on the main page needs to be replaced." It is now a recording of
 * the real app on the public demo seed, made by e2e/scripts/make-demo-gif.sh, and SPJ
 * approved it on 2026-12-01 ("Yes, use it"). The recorder checks every step's visible
 * text for real names; this pins the result.
 */
const ROOT = join(__dirname, '..', '..');
const GIF = join(ROOT, 'docs', 'demo.gif');

function gifInfo(buf: Buffer) {
  return {
    sig: buf.subarray(0, 6).toString('latin1'),
    width: buf.readUInt16LE(6),
    height: buf.readUInt16LE(8),
    // One Graphic Control Extension per frame.
    frames: buf.toString('latin1').split('\x21\xF9\x04').length - 1,
  };
}

test.describe('README demo is a recording of the real app [lo-pi0q]', () => {
  test('the README shows docs/demo.gif with alt text that says what it shows', () => {
    const readme = readFileSync(join(ROOT, 'README.md'), 'utf-8');
    const img = readme.match(/!\[([^\]]*)\]\(docs\/demo\.gif\)/);
    expect(img, 'README image').toBeTruthy();
    expect(img![1]).toMatch(/demo data/i);
    expect(img![1]).not.toMatch(/paste, annotate, create/);
  });

  test('docs/demo.gif is the recording: animated, 960 wide, under 3 MB', () => {
    const buf = readFileSync(GIF);
    const info = gifInfo(buf);
    expect(info.sig).toBe('GIF89a');
    expect(info.width).toBe(960);
    expect(info.frames).toBeGreaterThan(50);
    expect(statSync(GIF).size).toBeLessThan(3 * 1024 * 1024);
  });

  test('docs/demo.png is gone and nothing uses it', () => {
    expect(existsSync(join(ROOT, 'docs', 'demo.png'))).toBe(false);
    // git grep exits 1 when nothing matches: that is the pass.
    const r = spawnSync(
      'git',
      [
        'grep',
        '-l',
        '-E',
        // A use of the file (markdown image/link or HTML src), not a mention that it was removed.
        '\\]\\([^)]*demo\\.png|src=["\']?[^"\' >]*demo\\.png',
        '--',
        '.',
        ':!docs/audits',
        ':!docs/archive',
        ':!SESSION_TRACKER.md',
        ':!SESSION_STATUS.md',
        ':!.beads',
        ':!e2e/specs/lo-pi0q.spec.ts',
      ],
      { cwd: ROOT, encoding: 'utf-8' },
    );
    expect(r.status, r.stdout).toBe(1);
  });

  test('the recorder keeps its real-data guards', () => {
    const rec = readFileSync(join(ROOT, 'e2e', 'scripts', 'record-demo.mjs'), 'utf-8');
    expect(rec).toContain('async function audit(');
    expect(rec).toMatch(/still-here/);
    const sh = readFileSync(join(ROOT, 'e2e', 'scripts', 'make-demo-gif.sh'), 'utf-8');
    expect(sh).toContain('@vandalway');
    expect(sh).toContain('robot-stack.sh');
  });

  test('the GIF renders in a browser', async ({ page }) => {
    const b64 = readFileSync(GIF).toString('base64');
    await page.setContent(`<img id="demo" src="data:image/gif;base64,${b64}">`);
    const width = await page.locator('#demo').evaluate(async (el: HTMLImageElement) => {
      await el.decode();
      return el.naturalWidth;
    });
    expect(width).toBe(960);
  });
});
