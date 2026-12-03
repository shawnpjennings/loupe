import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdirSync, rmSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { randomUUID } from 'node:crypto';
import { saveImage, sanitizeFilename, resolveUniqueFilename } from '../src/services/image-save.js';

// Minimal 1x1 red PNG as base64
const TINY_PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8/5+hHgAHggJ/PchI7wAAAABJRU5ErkJggg==';

function createTempWorkspace(): string {
  const dir = join(tmpdir(), `loupe-test-workspace-${randomUUID()}`);
  mkdirSync(dir, { recursive: true });
  return dir;
}

describe('sanitizeFilename', () => {
  it('replaces spaces with hyphens', () => {
    expect(sanitizeFilename('my screenshot.png')).toBe('my-screenshot.png');
  });

  it('replaces special characters with hyphens', () => {
    expect(sanitizeFilename('bug@#$test!.png')).toBe('bug-test-.png');
  });

  it('collapses multiple hyphens', () => {
    expect(sanitizeFilename('a---b---c.png')).toBe('a-b-c.png');
  });

  it('lowercases the filename', () => {
    expect(sanitizeFilename('MyBug.PNG')).toBe('mybug.png');
  });

  it('preserves dots and hyphens in normal filenames', () => {
    expect(sanitizeFilename('bug-2026-02-27.png')).toBe('bug-2026-02-27.png');
  });
});

describe('resolveUniqueFilename', () => {
  let tempDir: string;

  beforeEach(() => {
    tempDir = createTempWorkspace();
  });

  afterEach(() => {
    rmSync(tempDir, { recursive: true, force: true });
  });

  it('returns original filename when no conflict', () => {
    expect(resolveUniqueFilename(tempDir, 'test.png')).toBe('test.png');
  });

  it('auto-increments when file exists', () => {
    writeFileSync(join(tempDir, 'test.png'), 'dummy');
    expect(resolveUniqueFilename(tempDir, 'test.png')).toBe('test-1.png');
  });

  it('increments further for multiple conflicts', () => {
    writeFileSync(join(tempDir, 'test.png'), 'dummy');
    writeFileSync(join(tempDir, 'test-1.png'), 'dummy');
    writeFileSync(join(tempDir, 'test-2.png'), 'dummy');
    expect(resolveUniqueFilename(tempDir, 'test.png')).toBe('test-3.png');
  });
});

describe('saveImage', () => {
  let tempDir: string;

  beforeEach(() => {
    tempDir = createTempWorkspace();
  });

  afterEach(() => {
    rmSync(tempDir, { recursive: true, force: true });
  });

  it('saves base64 PNG to correct path', () => {
    const result = saveImage(tempDir, 'docs/ticket_images', TINY_PNG_BASE64, 'bug-test.png');
    const absolutePath = join(tempDir, result.path);

    expect(existsSync(absolutePath)).toBe(true);
    // Verify it's a valid PNG (starts with PNG magic bytes)
    const contents = readFileSync(absolutePath);
    expect(contents[0]).toBe(0x89);
    expect(contents[1]).toBe(0x50); // P
    expect(contents[2]).toBe(0x4e); // N
    expect(contents[3]).toBe(0x47); // G
  });

  it('creates directory if not exists', () => {
    const screenshotDir = 'new/nested/dir';
    expect(existsSync(join(tempDir, screenshotDir))).toBe(false);

    saveImage(tempDir, screenshotDir, TINY_PNG_BASE64, 'test.png');

    expect(existsSync(join(tempDir, screenshotDir))).toBe(true);
  });

  it('sanitizes filenames', () => {
    const result = saveImage(tempDir, 'images', TINY_PNG_BASE64, 'My Bug Screenshot!.png');
    expect(result.path).toBe(join('images', 'my-bug-screenshot-.png'));
  });

  it('auto-increments duplicate filenames', () => {
    const r1 = saveImage(tempDir, 'images', TINY_PNG_BASE64, 'test.png');
    const r2 = saveImage(tempDir, 'images', TINY_PNG_BASE64, 'test.png');

    expect(r1.path).toBe(join('images', 'test.png'));
    expect(r2.path).toBe(join('images', 'test-1.png'));
  });

  it('returns correct relative path and markdown link', () => {
    const result = saveImage(tempDir, 'docs/ticket_images', TINY_PNG_BASE64, 'bug.png');
    expect(result.path).toBe(join('docs/ticket_images', 'bug.png'));
    expect(result.markdownLink).toBe(`![bug.png](${join('docs/ticket_images', 'bug.png')})`);
  });

  it('strips data URI prefix from base64 data', () => {
    const dataUri = `data:image/png;base64,${TINY_PNG_BASE64}`;
    const result = saveImage(tempDir, 'images', dataUri, 'test.png');
    const absolutePath = join(tempDir, result.path);

    expect(existsSync(absolutePath)).toBe(true);
    const contents = readFileSync(absolutePath);
    // Should still be a valid PNG
    expect(contents[0]).toBe(0x89);
  });
});
