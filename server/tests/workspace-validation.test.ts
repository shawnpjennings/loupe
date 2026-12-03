import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { randomUUID } from 'node:crypto';
import { isValidBeadsWorkspace } from '../src/services/workspace.js';

function createTempDir(): string {
  const dir = join(tmpdir(), `loupe-test-validation-${randomUUID()}`);
  mkdirSync(dir, { recursive: true });
  return dir;
}

describe('isValidBeadsWorkspace', () => {
  let tempDir: string;

  beforeEach(() => {
    tempDir = createTempDir();
  });

  afterEach(() => {
    rmSync(tempDir, { recursive: true, force: true });
  });

  it('returns false when .beads/ does not exist', () => {
    expect(isValidBeadsWorkspace(tempDir)).toBe(false);
  });

  it('returns false when .beads/ exists but metadata.json is missing', () => {
    mkdirSync(join(tempDir, '.beads'), { recursive: true });
    expect(isValidBeadsWorkspace(tempDir)).toBe(false);
  });

  it('returns false when metadata.json is not valid JSON', () => {
    const beadsDir = join(tempDir, '.beads');
    mkdirSync(beadsDir, { recursive: true });
    writeFileSync(join(beadsDir, 'metadata.json'), 'not json{{{');
    expect(isValidBeadsWorkspace(tempDir)).toBe(false);
  });

  it('returns true for valid metadata.json regardless of the backend field', () => {
    // Workspace validation was intentionally loosened in 4cd5dcf so legacy
    // SQLite workspaces (which may lack a backend field) are still accepted.
    // Any valid JSON object counts — the backend field is not inspected here.
    const beadsDir = join(tempDir, '.beads');
    mkdirSync(beadsDir, { recursive: true });
    writeFileSync(join(beadsDir, 'metadata.json'), JSON.stringify({ name: 'test' }));
    expect(isValidBeadsWorkspace(tempDir)).toBe(true);
  });

  it('returns false when metadata.json is a JSON array instead of object', () => {
    const beadsDir = join(tempDir, '.beads');
    mkdirSync(beadsDir, { recursive: true });
    writeFileSync(join(beadsDir, 'metadata.json'), JSON.stringify(['dolt']));
    expect(isValidBeadsWorkspace(tempDir)).toBe(false);
  });

  it('returns true with valid metadata.json containing backend: "dolt"', () => {
    const beadsDir = join(tempDir, '.beads');
    mkdirSync(beadsDir, { recursive: true });
    writeFileSync(
      join(beadsDir, 'metadata.json'),
      JSON.stringify({ backend: 'dolt', version: '1.0' }),
    );
    expect(isValidBeadsWorkspace(tempDir)).toBe(true);
  });

  it('returns true with valid metadata.json containing backend: "sqlite"', () => {
    const beadsDir = join(tempDir, '.beads');
    mkdirSync(beadsDir, { recursive: true });
    writeFileSync(
      join(beadsDir, 'metadata.json'),
      JSON.stringify({ backend: 'sqlite' }),
    );
    expect(isValidBeadsWorkspace(tempDir)).toBe(true);
  });

  it('returns false for a non-existent directory', () => {
    expect(isValidBeadsWorkspace(join(tempDir, 'does-not-exist'))).toBe(false);
  });
});
