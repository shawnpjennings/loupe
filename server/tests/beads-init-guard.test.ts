import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import {
  classifyPrefixRead,
  hasBeadsDatabase,
  isBdInitialized,
  isSeedOnlyWorkspace,
  seedIssuePrefix,
  shouldAutoInitBeads,
} from '../src/services/beads-init-guard.js';

describe('classifyPrefixRead [lo-bk26]', () => {
  it('a printed prefix is "set"', () => {
    expect(classifyPrefixRead({ ok: true, stdout: 'lo\n' })).toBe('set');
  });
  it('an explicit "not set" is "not-set"', () => {
    expect(classifyPrefixRead({ ok: true, stdout: 'issue_prefix (not set)' })).toBe('not-set');
  });
  it('"not initialized" on stderr of a failed call is "not-set"', () => {
    expect(classifyPrefixRead({ ok: false, stderr: 'Error: beads database not initialized' })).toBe(
      'not-set',
    );
  });
  it('a timeout / generic failure is "unknown" — the 2026-10-02 incident', () => {
    expect(classifyPrefixRead({ ok: false, stderr: 'Command failed: ETIMEDOUT' })).toBe('unknown');
    expect(classifyPrefixRead({ ok: false })).toBe('unknown');
  });
  it('empty successful output is "unknown"', () => {
    expect(classifyPrefixRead({ ok: true, stdout: '  \n' })).toBe('unknown');
  });
});

describe('hasBeadsDatabase [lo-bk26]', () => {
  let root: string;
  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'lo-bk26-'));
    mkdirSync(join(root, '.beads'));
  });
  afterEach(() => rmSync(root, { recursive: true, force: true }));

  it('empty .beads → no database', () => {
    expect(hasBeadsDatabase(root)).toBe(false);
  });
  it('port-only metadata.json (written before bd init) is NOT proof', () => {
    writeFileSync(join(root, '.beads', 'metadata.json'), '{"dolt_server_port":3307}');
    expect(hasBeadsDatabase(root)).toBe(false);
  });
  it('a bare dolt init (only .dolt) is NOT proof', () => {
    mkdirSync(join(root, '.beads', 'dolt', '.dolt'), { recursive: true });
    expect(hasBeadsDatabase(root)).toBe(false);
  });
  it('metadata naming a dolt_database is proof', () => {
    writeFileSync(join(root, '.beads', 'metadata.json'), '{"dolt_database":"beads_lo"}');
    expect(hasBeadsDatabase(root)).toBe(true);
  });
  it('a beads_* database directory under .beads/dolt is proof', () => {
    mkdirSync(join(root, '.beads', 'dolt', 'beads_lo'), { recursive: true });
    expect(hasBeadsDatabase(root)).toBe(true);
  });
  it('an embeddeddolt store is proof', () => {
    mkdirSync(join(root, '.beads', 'embeddeddolt'));
    expect(hasBeadsDatabase(root)).toBe(true);
  });
});

describe('shouldAutoInitBeads [lo-bk26]', () => {
  it('only explicit not-set on a workspace with no database may init', () => {
    expect(shouldAutoInitBeads('not-set', false)).toBe(true);
    expect(shouldAutoInitBeads('not-set', true)).toBe(false);
    expect(shouldAutoInitBeads('unknown', false)).toBe(false);
    expect(shouldAutoInitBeads('unknown', true)).toBe(false);
    expect(shouldAutoInitBeads('set', false)).toBe(false);
  });
});

describe('isBdInitialized [lo-1p6v]', () => {
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'lo-1p6v-guard-'));
    mkdirSync(join(dir, '.beads'), { recursive: true });
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it('no metadata.json → not initialized', () => {
    expect(isBdInitialized(dir)).toBe(false);
  });
  it('port-only metadata.json → not initialized', () => {
    writeFileSync(join(dir, '.beads', 'metadata.json'), JSON.stringify({ dolt_server_port: 1 }));
    expect(isBdInitialized(dir)).toBe(false);
  });
  it('an embeddeddolt store alone (what bd list creates) → not initialized', () => {
    mkdirSync(join(dir, '.beads', 'embeddeddolt'));
    expect(isBdInitialized(dir)).toBe(false);
  });
  it('metadata naming a dolt_database → initialized', () => {
    writeFileSync(join(dir, '.beads', 'metadata.json'), JSON.stringify({ dolt_database: 'x' }));
    expect(isBdInitialized(dir)).toBe(true);
  });
});

describe('seed-only workspaces [lo-oy36]', () => {
  let dir: string;
  const jsonl = (ids: string[]) =>
    ids.map((id) => JSON.stringify({ id, title: id })).join('\n') + '\n';
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'lo-oy36-'));
    mkdirSync(join(dir, '.beads'), { recursive: true });
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it('issues.jsonl and no database → seed-only', () => {
    writeFileSync(join(dir, '.beads', 'issues.jsonl'), jsonl(['still-here-a1', 'still-here-b2']));
    expect(isSeedOnlyWorkspace(dir)).toBe(true);
  });
  it('no issues.jsonl → not a seed', () => {
    expect(isSeedOnlyWorkspace(dir)).toBe(false);
  });
  it('a bd-initialized workspace (metadata names a dolt_database) → not a seed', () => {
    writeFileSync(join(dir, '.beads', 'issues.jsonl'), jsonl(['lo-a1']));
    writeFileSync(
      join(dir, '.beads', 'metadata.json'),
      JSON.stringify({ dolt_database: 'beads_lo' }),
    );
    expect(isSeedOnlyWorkspace(dir)).toBe(false);
  });
  it('an embedded store → not a seed', () => {
    writeFileSync(join(dir, '.beads', 'issues.jsonl'), jsonl(['lo-a1']));
    mkdirSync(join(dir, '.beads', 'embeddeddolt'));
    expect(isSeedOnlyWorkspace(dir)).toBe(false);
  });
  it('an older SQLite database (.beads/*.db) → not a seed', () => {
    writeFileSync(join(dir, '.beads', 'issues.jsonl'), jsonl(['lo-a1']));
    writeFileSync(join(dir, '.beads', 'beads.db'), '');
    expect(isSeedOnlyWorkspace(dir)).toBe(false);
  });
  it('seedIssuePrefix returns the shared prefix, or null when ids differ', () => {
    writeFileSync(join(dir, '.beads', 'issues.jsonl'), jsonl(['still-here-a1', 'still-here-b2']));
    expect(seedIssuePrefix(dir)).toBe('still-here');
    writeFileSync(join(dir, '.beads', 'issues.jsonl'), jsonl(['still-here-a1', 'other-b2']));
    expect(seedIssuePrefix(dir)).toBe(null);
  });
});
