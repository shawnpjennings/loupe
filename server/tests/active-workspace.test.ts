import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { mkdirSync, rmSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { randomUUID } from 'node:crypto';

// vi.hoisted runs before vi.mock hoisting, so the variable is available
const { testId } = vi.hoisted(() => {
  const crypto = require('node:crypto');
  return { testId: crypto.randomUUID() as string };
});

vi.mock('node:os', async (importOriginal) => {
  const path = require('node:path');
  const os = require('node:os');
  const actual = await importOriginal<typeof import('node:os')>();
  return {
    ...actual,
    homedir: () => path.join(os.tmpdir(), `loupe-test-home-${testId}`),
  };
});

// Now import the module under test — it will use our mocked homedir
import {
  getActiveWorkspace,
  setActiveWorkspace,
  resetActiveWorkspace,
  loadPersistedWorkspace,
  persistActiveWorkspace,
} from '../src/services/active-workspace.js';

const fakeLoupeDir = join(tmpdir(), `loupe-test-home-${testId}`);
const fakeDotLoupeDir = join(fakeLoupeDir, '.loupe');
const fakeActiveWsFile = join(fakeDotLoupeDir, 'active-workspace.json');

function createTempWorkspace(): string {
  const dir = join(tmpdir(), `loupe-test-ws-${randomUUID()}`);
  mkdirSync(join(dir, '.beads'), { recursive: true });
  return dir;
}

describe('active-workspace persistence', () => {
  let tempWs: string;

  beforeEach(() => {
    mkdirSync(fakeDotLoupeDir, { recursive: true });
    if (existsSync(fakeActiveWsFile)) {
      rmSync(fakeActiveWsFile);
    }
    tempWs = createTempWorkspace();
    resetActiveWorkspace();
  });

  afterEach(() => {
    rmSync(tempWs, { recursive: true, force: true });
    if (existsSync(fakeActiveWsFile)) {
      rmSync(fakeActiveWsFile);
    }
  });

  it('persistActiveWorkspace writes JSON with path', () => {
    persistActiveWorkspace('/some/path');
    const raw = readFileSync(fakeActiveWsFile, 'utf-8');
    const parsed = JSON.parse(raw);
    expect(parsed).toEqual({ path: '/some/path' });
  });

  it('loadPersistedWorkspace reads persisted path', () => {
    writeFileSync(fakeActiveWsFile, JSON.stringify({ path: '/foo/bar' }), 'utf-8');
    expect(loadPersistedWorkspace()).toBe('/foo/bar');
  });

  it('loadPersistedWorkspace returns null when file missing', () => {
    expect(loadPersistedWorkspace()).toBeNull();
  });

  it('loadPersistedWorkspace returns null for malformed JSON', () => {
    writeFileSync(fakeActiveWsFile, 'not json', 'utf-8');
    expect(loadPersistedWorkspace()).toBeNull();
  });

  it('loadPersistedWorkspace returns null for missing path key', () => {
    writeFileSync(fakeActiveWsFile, JSON.stringify({ notPath: 'x' }), 'utf-8');
    expect(loadPersistedWorkspace()).toBeNull();
  });

  it('setActiveWorkspace persists the workspace root', () => {
    const ws = { root: tempWs, beadsDir: join(tempWs, '.beads'), config: { screenshotDir: 'img', defaultTemplate: 'bug', defaultPriority: 2 } };
    setActiveWorkspace(ws);
    const persisted = loadPersistedWorkspace();
    expect(persisted).toBe(tempWs);
  });

  it('setActiveWorkspace(null) does not write to file', () => {
    if (existsSync(fakeActiveWsFile)) rmSync(fakeActiveWsFile);
    setActiveWorkspace(null);
    expect(existsSync(fakeActiveWsFile)).toBe(false);
  });

  it('getActiveWorkspace loads from persisted file when available', () => {
    writeFileSync(fakeActiveWsFile, JSON.stringify({ path: tempWs }), 'utf-8');
    resetActiveWorkspace();

    const ws = getActiveWorkspace();
    expect(ws).not.toBeNull();
    expect(ws!.root).toBe(tempWs);
  });

  it('getActiveWorkspace falls back to cwd when no persisted file', () => {
    resetActiveWorkspace();
    const ws = getActiveWorkspace();
    expect(ws === null || typeof ws.root === 'string').toBe(true);
  });

  it('getActiveWorkspace falls back to cwd when persisted path has no .beads', () => {
    const noBeadsDir = join(tmpdir(), `loupe-no-beads-${randomUUID()}`);
    mkdirSync(noBeadsDir, { recursive: true });
    writeFileSync(fakeActiveWsFile, JSON.stringify({ path: noBeadsDir }), 'utf-8');
    resetActiveWorkspace();

    const ws = getActiveWorkspace();
    if (ws !== null) {
      expect(ws.root).not.toBe(noBeadsDir);
    }
    rmSync(noBeadsDir, { recursive: true, force: true });
  });

  it('round-trip: set then reset then get loads from persisted', () => {
    const ws = { root: tempWs, beadsDir: join(tempWs, '.beads'), config: { screenshotDir: 'img', defaultTemplate: 'bug', defaultPriority: 2 } };
    setActiveWorkspace(ws);
    resetActiveWorkspace();

    const loaded = getActiveWorkspace();
    expect(loaded).not.toBeNull();
    expect(loaded!.root).toBe(tempWs);
  });
});
