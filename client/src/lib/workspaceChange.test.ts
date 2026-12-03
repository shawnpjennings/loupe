import { describe, it, expect } from 'vitest';
import { shouldResetOnWorkspaceChange } from './workspaceChange';

describe('shouldResetOnWorkspaceChange [lo-2u1p]', () => {
  it('the first report after load (no previous workspace) never resets', () => {
    expect(shouldResetOnWorkspaceChange(null, '/p/loupe')).toBe(false);
  });
  it('re-reporting the same workspace (refetch) never resets', () => {
    expect(shouldResetOnWorkspaceChange('/p/loupe', '/p/loupe')).toBe(false);
  });
  it('a real switch to a different workspace resets', () => {
    expect(shouldResetOnWorkspaceChange('/p/loupe', '/p/other')).toBe(true);
  });
  it('keys on path, so two workspaces sharing a folder name still count as a switch', () => {
    expect(shouldResetOnWorkspaceChange('/a/loupe', '/b/loupe')).toBe(true);
  });
});
