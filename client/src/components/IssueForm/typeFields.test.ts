import { describe, it, expect } from 'vitest';
import { migrateTypeFields } from './typeFields';

describe('migrateTypeFields', () => {
  it('preserves steps text when switching bug → task', () => {
    const next = migrateTypeFields('bug', 'task', {
      steps: '1. Open app\n2. Click save',
      actual: '',
      expected: '',
    });
    expect(next.description).toContain('Open app');
  });

  it('copies shared description key between task and chore', () => {
    const next = migrateTypeFields('task', 'chore', {
      description: 'Refactor auth module',
      checklist: 'item one',
    });
    expect(next.description).toBe('Refactor auth module');
    expect(next.checklist).toBe('item one');
  });

  it('no-ops when type unchanged', () => {
    const fields = { steps: 'keep me', actual: '', expected: '' };
    expect(migrateTypeFields('bug', 'bug', fields)).toEqual(fields);
  });
});
