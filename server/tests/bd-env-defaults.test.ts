import { describe, it, expect } from 'vitest';
import { applyBdEnvDefaults } from '../src/services/bd-env-defaults.js';
import { bdExecEnv } from '../src/services/bd-cli.js';

describe('bd env defaults (lo-sacp)', () => {
  it('turns off bd auto-staging of issues.jsonl when unset', () => {
    expect(applyBdEnvDefaults({}).BD_EXPORT_GIT_ADD).toBe('false');
    expect(applyBdEnvDefaults({ BD_EXPORT_GIT_ADD: '' }).BD_EXPORT_GIT_ADD).toBe('false');
  });

  it('keeps a value the user set', () => {
    expect(applyBdEnvDefaults({ BD_EXPORT_GIT_ADD: 'true' }).BD_EXPORT_GIT_ADD).toBe('true');
  });

  it('bdExecEnv carries the default', () => {
    const before = process.env.BD_EXPORT_GIT_ADD;
    delete process.env.BD_EXPORT_GIT_ADD;
    try {
      expect(bdExecEnv().BD_EXPORT_GIT_ADD).toBe('false');
    } finally {
      if (before !== undefined) process.env.BD_EXPORT_GIT_ADD = before;
    }
  });
});
