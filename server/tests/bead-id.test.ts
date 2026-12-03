import { describe, expect, it } from 'vitest';
import { isValidBeadId } from '../src/services/bead-id.js';

// lo-sy32: every id bd can produce must pass; anything that could read as a flag must not.
describe('isValidBeadId', () => {
  it.each([
    'lo-abc',
    'lo-3naj',
    'still-here-bos',
    'still-here-jzb.1',
    'lo-3naj.4',
    'lo-x.1.2',
    'beads_lo-a1b2',
    'my-app-v2-0l1v',
    'LO-ABC',
  ])('accepts %s', (id) => {
    expect(isValidBeadId(id)).toBe(true);
  });

  it.each([
    '',
    'abc',
    '--all',
    '-lo-abc',
    'lo-',
    'lo-abc.',
    'lo-abc.x',
    'lo abc',
    'lo-abc;rm',
    'lo-abc/../x',
    '../lo-abc',
    'lo--abc',
    `lo-${'a'.repeat(300)}`,
  ])('rejects %j', (id) => {
    expect(isValidBeadId(id)).toBe(false);
  });

  it('rejects non-strings', () => {
    expect(isValidBeadId(undefined)).toBe(false);
    expect(isValidBeadId(42)).toBe(false);
  });
});
