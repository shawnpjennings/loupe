import { describe, it, expect } from 'vitest';
import {
  parseAc,
  serializeAc,
  isAcEmpty,
  DEFAULT_NEW_AC_STATE,
  EMPTY_AC_STATE,
  type AcState,
} from './acBuilder';

describe('serializeAc', () => {
  it('emits the default new-bead AC (CODE + BROWSER)', () => {
    expect(serializeAc(DEFAULT_NEW_AC_STATE)).toBe(
      '- [ ] CODE PASS — agent must test using code\n- [ ] BROWSER PASS — agent must test using browser',
    );
  });

  it('emits an enabled category without detail as a bare checkbox', () => {
    const state: AcState = { ...EMPTY_AC_STATE, code: { enabled: true, text: '' } };
    expect(serializeAc(state)).toBe('- [ ] CODE PASS');
  });

  it('emits categories in fixed order then custom', () => {
    const state: AcState = {
      code: { enabled: true, text: 'c' },
      browser: { enabled: true, text: 'b' },
      userReq: { enabled: true, text: 'u' },
      custom: { enabled: true, text: 'first\nsecond' },
    };
    expect(serializeAc(state)).toBe(
      [
        '- [ ] CODE PASS — c',
        '- [ ] BROWSER PASS — b',
        '- [ ] USER REQ — u',
        '- [ ] first',
        '- [ ] second',
      ].join('\n'),
    );
  });

  it('skips disabled categories and blank custom lines', () => {
    const state: AcState = {
      code: { enabled: false, text: 'ignored' },
      browser: { enabled: true, text: '' },
      userReq: { enabled: false, text: '' },
      custom: { enabled: true, text: 'a\n\n  \nb' },
    };
    expect(serializeAc(state)).toBe('- [ ] BROWSER PASS\n- [ ] a\n- [ ] b');
  });

  it('keeps an existing checkbox marker on a custom line', () => {
    const state: AcState = {
      ...EMPTY_AC_STATE,
      custom: { enabled: true, text: '- [x] already done\nplain line' },
    };
    expect(serializeAc(state)).toBe('- [x] already done\n- [ ] plain line');
  });

  it('preserves done state on fixed categories', () => {
    const state: AcState = {
      ...EMPTY_AC_STATE,
      code: { enabled: true, text: 'x', done: true },
    };
    expect(serializeAc(state)).toBe('- [x] CODE PASS — x');
  });
});

describe('parseAc', () => {
  it('returns all-disabled for empty input', () => {
    expect(parseAc('')).toEqual(EMPTY_AC_STATE);
    expect(parseAc(null)).toEqual(EMPTY_AC_STATE);
    expect(parseAc(undefined)).toEqual(EMPTY_AC_STATE);
  });

  it('parses the three fixed prefixes with detail', () => {
    const state = parseAc(
      '- [ ] CODE PASS — do code\n- [ ] BROWSER PASS — do browser\n- [ ] USER REQ — login works',
    );
    expect(state.code).toMatchObject({ enabled: true, text: 'do code', done: false });
    expect(state.browser).toMatchObject({ enabled: true, text: 'do browser', done: false });
    expect(state.userReq).toMatchObject({ enabled: true, text: 'login works', done: false });
    expect(state.custom.enabled).toBe(false);
  });

  it('parses checked items (preserves done)', () => {
    const state = parseAc('- [x] CODE PASS — done');
    expect(state.code).toMatchObject({ enabled: true, text: 'done', done: true });
  });

  it('tolerates separator and case variants', () => {
    expect(parseAc('- [ ] code pass: detail').code).toMatchObject({
      enabled: true,
      text: 'detail',
      done: false,
    });
    expect(parseAc('- [ ] USER REQ').userReq).toMatchObject({
      enabled: true,
      text: '',
      done: false,
    });
  });

  it('routes unrecognized lines to custom verbatim', () => {
    const state = parseAc('- [ ] CODE PASS — c\n- [ ] something bespoke\nstray prose');
    expect(state.code.enabled).toBe(true);
    expect(state.custom.enabled).toBe(true);
    expect(state.custom.text).toBe('- [ ] something bespoke\nstray prose');
  });
});

describe('round-trip', () => {
  const cases: AcState[] = [
    DEFAULT_NEW_AC_STATE,
    {
      code: { enabled: true, text: 'c', done: false },
      browser: { enabled: true, text: '', done: false },
      userReq: { enabled: true, text: 'u', done: true },
      custom: { enabled: true, text: '- [x] custom done\n- [ ] custom todo' },
    },
  ];

  it.each(cases)('parseAc(serializeAc(x)) deep-equals normalized x [%#]', (state) => {
    const ac = serializeAc(state);
    const reparsed = parseAc(ac);
    expect(serializeAc(reparsed)).toBe(ac);
  });
});

describe('isAcEmpty', () => {
  it('is true for the empty state and false for the default', () => {
    expect(isAcEmpty(EMPTY_AC_STATE)).toBe(true);
    expect(isAcEmpty(DEFAULT_NEW_AC_STATE)).toBe(false);
  });

  it('is true when enabled categories have no serializable content', () => {
    expect(isAcEmpty({ ...EMPTY_AC_STATE, custom: { enabled: true, text: '\n  \n' } })).toBe(true);
  });
});

// lo-rjra: saving a bead rewrote `1. [x] …` to `- [ ] 1. [x] …`. Every list form the
// a tool or a person writes must survive parse → serialize byte for byte, and adding
// a custom line must touch no other line.
describe('lossless round trip of stored AC (lo-rjra)', () => {
  const stored = [
    '- [x] CODE PASS — vitest 12/12',
    '- [ ] BROWSER PASS: walked the editor',
    '- [ ] custom todo',
    '- [x] custom done',
    '1. [x] GET /api/thing returns 200',
    '2. [ ] second numbered check',
    '3. Spec e2e/specs/lo-x.spec.ts covers it',
    '4) paren numbered',
    '* star bullet',
    '- plain bullet',
  ].join('\n');

  it('serializeAc(parseAc(ac)) === ac for every list form', () => {
    expect(serializeAc(parseAc(stored))).toBe(stored);
  });

  it('adding a custom line appends it and leaves every other line identical', () => {
    const state = parseAc(stored);
    state.custom = { ...state.custom, text: `${state.custom.text}\nnew line from the editor` };
    expect(serializeAc(state)).toBe(`${stored}\n- [ ] new line from the editor`);
  });

  it('a fixed line is rewritten only when its text changes, and keeps its tick', () => {
    const state = parseAc(stored);
    state.code = { ...state.code, text: 'vitest 13/13' };
    const lines = serializeAc(state).split('\n');
    expect(lines[0]).toBe('- [x] CODE PASS — vitest 13/13');
    expect(lines.slice(1).join('\n')).toBe(stored.split('\n').slice(1).join('\n'));
  });

  it('bare text in the custom box still becomes a checklist item', () => {
    expect(serializeAc({ ...EMPTY_AC_STATE, custom: { enabled: true, text: 'do it' } })).toBe(
      '- [ ] do it',
    );
  });
});
