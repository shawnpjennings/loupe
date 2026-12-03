import { describe, it, expect } from 'vitest';
import { keepBeadsExcludeLines } from '../src/services/automatic-init-restore.js';

describe('keepBeadsExcludeLines (lo-mgsj)', () => {
  const bdAdded = '# fork protection\n.beads/\n**/RECOVERY*.md\n**/SESSION*.md\n';

  it('keeps only the .beads lines bd appended', () => {
    const before = '# git ls-files --others --exclude-from=.git/info/exclude\n';
    expect(keepBeadsExcludeLines(before, before + bdAdded)).toBe(before + '.beads/\n');
  });

  it('never removes lines the user already had', () => {
    const before = '**/SESSION*.md\nsecret.txt\n';
    expect(keepBeadsExcludeLines(before, before + bdAdded)).toBe(before + '.beads/\n');
  });

  it('handles a missing exclude file and one without a trailing newline', () => {
    expect(keepBeadsExcludeLines(null, bdAdded)).toBe('.beads/\n');
    expect(keepBeadsExcludeLines('a', 'a\n.beads/\n')).toBe('a\n.beads/\n');
  });

  it('returns the original when bd added nothing about .beads', () => {
    expect(keepBeadsExcludeLines('x\n', 'x\n**/SESSION*.md\n')).toBe('x\n');
  });
});
