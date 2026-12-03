/**
 * Structured Acceptance Criteria builder (lo-9skm).
 *
 * Loupe authors the real `acceptance_criteria` markdown checklist from four
 * toggleable categories — CODE, BROWSER, USER REQ, CUSTOM — instead of a freeform
 * textarea. parseAc/serializeAc round-trip the structured field, preserving the
 * checked state (`[x]`) of items so editing a bead never wipes ticked-off AC.
 */

export interface AcCategoryState {
  enabled: boolean;
  text: string;
  /** Parsed completion marker — preserved on re-save; not user-editable in Loupe. */
  done?: boolean;
  /**
   * The stored line this category was parsed from. Re-emitted byte-for-byte
   * while `text` and `done` are unchanged, so saving never rewrites a line the
   * user didn't touch (lo-rjra).
   */
  raw?: string;
}

export interface AcState {
  code: AcCategoryState;
  browser: AcCategoryState;
  userReq: AcCategoryState;
  /** `text` is multiline; each non-empty line is its own AC item. */
  custom: AcCategoryState;
}

export type AcFixedKey = 'code' | 'browser' | 'userReq';

/** Fixed-category prefixes, in emission order. */
export const AC_PREFIX: Record<AcFixedKey, string> = {
  code: 'CODE PASS',
  browser: 'BROWSER PASS',
  userReq: 'USER REQ',
};

const FIXED_ORDER: AcFixedKey[] = ['code', 'browser', 'userReq'];

export const EMPTY_AC_STATE: AcState = {
  code: { enabled: false, text: '' },
  browser: { enabled: false, text: '' },
  userReq: { enabled: false, text: '' },
  custom: { enabled: false, text: '' },
};

/** New-bead default: CODE + BROWSER on, with the standard detail text. */
export const DEFAULT_NEW_AC_STATE: AcState = {
  code: { enabled: true, text: 'agent must test using code' },
  browser: { enabled: true, text: 'agent must test using browser' },
  userReq: { enabled: false, text: '' },
  custom: { enabled: false, text: '' },
};

/** A markdown checklist line: `- [ ] body` / `- [x] body`. Captures done + body. */
const CHECKBOX_RE = /^\s*-\s*\[([ xX]?)\]\s*(.*)$/;

/**
 * A line that is already a list item: `- …`, `* …`, `+ …`, `1. …`, `1) …`, with
 * or without a checkbox. Agents and tools often write numbered lines (`1. [x] …`)
 * and plain numbered requirements (`1. Spec …`); these are kept verbatim
 * instead of getting a second `- [ ]` marker (lo-rjra).
 */
const LIST_ITEM_RE = /^(?:[-*+]|\d+[.)])\s/;

/** Match a fixed-category body, e.g. "CODE PASS — detail" / "USER REQ: detail". */
function matchFixed(body: string): { key: AcFixedKey; text: string } | null {
  for (const key of FIXED_ORDER) {
    const prefix = AC_PREFIX[key];
    const re = new RegExp(`^${prefix}\\b\\s*(?:[—–:-]+\\s*)?(.*)$`, 'i');
    const m = body.match(re);
    if (m) return { key, text: m[1].trim() };
  }
  return null;
}

/**
 * Parse a stored `acceptance_criteria` string into builder state.
 * Recognized fixed-category lines populate their toggle; everything else is
 * appended verbatim (marker preserved) to the CUSTOM textarea. Lossless.
 */
export function parseAc(ac: string | null | undefined): AcState {
  const state: AcState = {
    code: { enabled: false, text: '' },
    browser: { enabled: false, text: '' },
    userReq: { enabled: false, text: '' },
    custom: { enabled: false, text: '' },
  };
  if (!ac || !ac.trim()) return state;

  const customLines: string[] = [];

  for (const rawLine of ac.split('\n')) {
    if (!rawLine.trim()) continue;
    const cb = rawLine.match(CHECKBOX_RE);
    const done = cb ? /x/i.test(cb[1]) : false;
    const body = cb ? cb[2].trim() : rawLine.trim();

    const fixed = matchFixed(body);
    if (fixed) {
      state[fixed.key] = { enabled: true, text: fixed.text, done, raw: rawLine.trimEnd() };
    } else {
      customLines.push(rawLine.trimEnd());
    }
  }

  if (customLines.length > 0) {
    state.custom = { enabled: true, text: customLines.join('\n') };
  }

  return state;
}

function fixedLine(key: AcFixedKey, cat: AcCategoryState): string {
  if (cat.raw !== undefined) {
    const again = parseAc(cat.raw)[key];
    if (again.enabled && again.text === cat.text.trim() && !!again.done === !!cat.done) {
      return cat.raw;
    }
  }
  const mark = cat.done ? 'x' : ' ';
  const detail = cat.text.trim() ? ` — ${cat.text.trim()}` : '';
  return `- [${mark}] ${AC_PREFIX[key]}${detail}`;
}

/**
 * Compose builder state back into an `acceptance_criteria` string.
 * Only enabled categories are emitted, in fixed order then custom. A fixed line
 * whose text and tick are unchanged is emitted exactly as stored. Custom lines
 * that are already list items (`- [x] …`, `1. [x] …`, `1. …`) are kept as they
 * are; bare text gets `- [ ] `.
 */
export function serializeAc(state: AcState): string {
  const lines: string[] = [];

  for (const key of FIXED_ORDER) {
    const cat = state[key];
    if (cat.enabled) lines.push(fixedLine(key, cat));
  }

  if (state.custom.enabled) {
    for (const rawLine of state.custom.text.split('\n')) {
      const line = rawLine.trim();
      if (!line) continue;
      lines.push(LIST_ITEM_RE.test(line) ? line : `- [ ] ${line}`);
    }
  }

  return lines.join('\n');
}

/** True when the state would serialize to nothing (drives dirty + undefined-on-save). */
export function isAcEmpty(state: AcState): boolean {
  return serializeAc(state).trim() === '';
}
