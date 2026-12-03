import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdirSync, writeFileSync, rmSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { randomUUID } from 'node:crypto';
import { detectWorkspace, loadConfig, saveConfig } from '../src/services/workspace.js';
import { DEFAULT_CONFIG } from '../src/types.js';

function createTempWorkspace(): string {
  const dir = join(tmpdir(), `loupe-test-workspace-${randomUUID()}`);
  mkdirSync(dir, { recursive: true });
  return dir;
}

describe('workspace detection', () => {
  let tempDir: string;

  beforeEach(() => {
    tempDir = createTempWorkspace();
  });

  afterEach(() => {
    rmSync(tempDir, { recursive: true, force: true });
  });

  it('detects .beads/ directory at the given path', () => {
    mkdirSync(join(tempDir, '.beads'), { recursive: true });
    const result = detectWorkspace(tempDir);
    expect(result).not.toBeNull();
    expect(result!.root).toBe(tempDir);
    expect(result!.beadsDir).toBe(join(tempDir, '.beads'));
  });

  it('detects .beads/ by walking up from a nested directory', () => {
    mkdirSync(join(tempDir, '.beads'), { recursive: true });
    const nested = join(tempDir, 'src', 'services', 'deep');
    mkdirSync(nested, { recursive: true });

    const result = detectWorkspace(nested);
    expect(result).not.toBeNull();
    expect(result!.root).toBe(tempDir);
  });

  it('returns null when no .beads/ found', () => {
    // tempDir has no .beads/
    const result = detectWorkspace(tempDir);
    expect(result).toBeNull();
  });

  it('returns default config when no .loupe.json exists', () => {
    mkdirSync(join(tempDir, '.beads'), { recursive: true });
    const result = detectWorkspace(tempDir);
    expect(result).not.toBeNull();
    expect(result!.config).toEqual(DEFAULT_CONFIG);
  });

  it('loads .loupe.json config if present', () => {
    mkdirSync(join(tempDir, '.beads'), { recursive: true });
    const customConfig = {
      screenshotDir: 'screenshots',
      defaultTemplate: 'task',
      defaultPriority: 3,
    };
    writeFileSync(join(tempDir, '.loupe.json'), JSON.stringify(customConfig));

    const result = detectWorkspace(tempDir);
    expect(result).not.toBeNull();
    expect(result!.config.screenshotDir).toBe('screenshots');
    expect(result!.config.defaultTemplate).toBe('task');
    expect(result!.config.defaultPriority).toBe(3);
  });

  it('falls back to defaults for missing config fields', () => {
    mkdirSync(join(tempDir, '.beads'), { recursive: true });
    writeFileSync(join(tempDir, '.loupe.json'), JSON.stringify({ screenshotDir: 'custom' }));

    const config = loadConfig(tempDir);
    expect(config.screenshotDir).toBe('custom');
    expect(config.defaultTemplate).toBe(DEFAULT_CONFIG.defaultTemplate);
    expect(config.defaultPriority).toBe(DEFAULT_CONFIG.defaultPriority);
  });

  it('handles malformed .loupe.json gracefully', () => {
    mkdirSync(join(tempDir, '.beads'), { recursive: true });
    writeFileSync(join(tempDir, '.loupe.json'), 'not valid json{{{');

    const result = detectWorkspace(tempDir);
    expect(result).not.toBeNull();
    expect(result!.config).toEqual(DEFAULT_CONFIG);
  });
});

describe('saveConfig', () => {
  let tempDir: string;

  beforeEach(() => {
    tempDir = createTempWorkspace();
  });

  afterEach(() => {
    rmSync(tempDir, { recursive: true, force: true });
  });

  it('writes .loupe.json to workspace root', () => {
    const config = { screenshotDir: 'images', defaultTemplate: 'bug', defaultPriority: 1 };
    saveConfig(tempDir, config);

    expect(existsSync(join(tempDir, '.loupe.json'))).toBe(true);
    const loaded = loadConfig(tempDir);
    expect(loaded).toEqual(config);
  });
});
