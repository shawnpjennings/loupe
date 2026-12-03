import { describe, it, expect, afterEach } from 'vitest';
import { join } from 'node:path';
import { homedir } from 'node:os';
import { loupeHomeDir } from '../src/services/loupe-home.js';

describe('loupeHomeDir [lo-zy1r]', () => {
  const original = process.env.LOUPE_HOME;
  afterEach(() => {
    if (original === undefined) delete process.env.LOUPE_HOME;
    else process.env.LOUPE_HOME = original;
  });

  it('defaults to ~/.loupe', () => {
    delete process.env.LOUPE_HOME;
    expect(loupeHomeDir()).toBe(join(homedir(), '.loupe'));
  });

  it('LOUPE_HOME overrides it, read at call time (not import time)', () => {
    process.env.LOUPE_HOME = '/tmp/loupe-e2e-home-test';
    expect(loupeHomeDir()).toBe('/tmp/loupe-e2e-home-test');
  });

  it('a blank LOUPE_HOME falls back to ~/.loupe', () => {
    process.env.LOUPE_HOME = '  ';
    expect(loupeHomeDir()).toBe(join(homedir(), '.loupe'));
  });
});
