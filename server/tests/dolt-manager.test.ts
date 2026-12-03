import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { join } from 'node:path';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import {
  isDoltInitialized,
  isDoltDirEmpty,
  isPortInUse,
  findAvailablePort,
  getManagedPort,
  explainDoltFailure,
} from '../src/services/dolt-manager.js';

describe('dolt-manager', () => {
  let tempDir: string;

  beforeEach(() => {
    tempDir = mkdtempSync(join(tmpdir(), 'loupe-dolt-test-'));
  });

  afterEach(() => {
    rmSync(tempDir, { recursive: true, force: true });
  });

  describe('isDoltInitialized', () => {
    it('returns false for non-existent directory', () => {
      expect(isDoltInitialized(join(tempDir, 'nope'))).toBe(false);
    });

    it('returns false for empty directory', () => {
      const doltDir = join(tempDir, 'dolt');
      mkdirSync(doltDir);
      expect(isDoltInitialized(doltDir)).toBe(false);
    });

    it('returns true when .dolt subdirectory exists', () => {
      const doltDir = join(tempDir, 'dolt');
      mkdirSync(doltDir);
      mkdirSync(join(doltDir, '.dolt'));
      expect(isDoltInitialized(doltDir)).toBe(true);
    });
  });

  describe('isDoltDirEmpty', () => {
    it('returns false for non-existent directory', () => {
      expect(isDoltDirEmpty(join(tempDir, 'nope'))).toBe(false);
    });

    it('returns true for empty directory', () => {
      const doltDir = join(tempDir, 'dolt');
      mkdirSync(doltDir);
      expect(isDoltDirEmpty(doltDir)).toBe(true);
    });

    it('returns false for directory with files', () => {
      const doltDir = join(tempDir, 'dolt');
      mkdirSync(doltDir);
      writeFileSync(join(doltDir, 'config.yaml'), 'test');
      expect(isDoltDirEmpty(doltDir)).toBe(false);
    });
  });

  describe('isPortInUse', () => {
    it('returns false for a port that is not in use', async () => {
      // Use a high random port unlikely to be in use
      const result = await isPortInUse(59999, '127.0.0.1');
      expect(result).toBe(false);
    });
  });

  describe('findAvailablePort', () => {
    it('returns a port number', async () => {
      const port = await findAvailablePort('127.0.0.1');
      expect(port).toBeGreaterThanOrEqual(3307);
      expect(port).toBeLessThanOrEqual(3320);
    });
  });

  describe('getManagedPort', () => {
    it('returns null for unknown workspace', () => {
      expect(getManagedPort('/nonexistent/path')).toBeNull();
    });
  });
});

describe('explainDoltFailure (lo-zu9f)', () => {
  it('names the install step when dolt is missing', () => {
    expect(explainDoltFailure({ code: 'ENOENT', message: 'spawn dolt ENOENT' })).toMatch(
      /Dolt is not installed/,
    );
  });
  it('gives the exact identity commands', () => {
    const msg = explainDoltFailure({
      message: 'Command failed: dolt init',
      stderr: 'Author identity unknown\n\nfatal: empty ident name not allowed',
    });
    expect(msg).toContain('dolt config --global --add user.name "Your Name"');
    expect(msg).toContain('dolt config --global --add user.email "you@example.com"');
  });
  it('passes other errors through', () => {
    expect(explainDoltFailure(new Error('disk full'))).toBe(
      'Failed to initialize Dolt database: disk full',
    );
  });
});
