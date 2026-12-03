export const ISSUE_TYPES = ['bug', 'task', 'feature', 'epic', 'chore', 'decision'] as const;
export type IssueType = (typeof ISSUE_TYPES)[number];

export interface TypeFieldDef {
  key: string;
  label: string;
  rows: number;
  /** Where this field maps on save — `ac` only used for feature acceptance criteria */
  target: 'description' | 'ac';
}

export const TYPE_FIELD_CONFIG: Record<IssueType, TypeFieldDef[]> = {
  bug: [
    { key: 'steps', label: 'Steps to reproduce', rows: 3, target: 'description' },
    { key: 'actual', label: 'Actual behavior', rows: 2, target: 'description' },
    { key: 'expected', label: 'Expected behavior', rows: 2, target: 'description' },
  ],
  task: [
    { key: 'description', label: 'Description', rows: 4, target: 'description' },
    { key: 'checklist', label: 'Checklist', rows: 3, target: 'description' },
  ],
  // Epic's old free-text 'Child beads' textarea was replaced by structured child
  // linking (lo-f4mx) — see the child-bead chips field in BeadEditor / IssueForm.
  epic: [{ key: 'description', label: 'Description', rows: 4, target: 'description' }],
  feature: [{ key: 'description', label: 'Description', rows: 4, target: 'description' }],
  chore: [
    { key: 'description', label: 'Description', rows: 4, target: 'description' },
    { key: 'checklist', label: 'Checklist', rows: 3, target: 'description' },
  ],
  decision: [
    { key: 'context', label: 'Context', rows: 3, target: 'description' },
    { key: 'options', label: 'Options considered', rows: 3, target: 'description' },
    { key: 'outcome', label: 'Decision', rows: 2, target: 'description' },
  ],
};

export function emptyTypeFields(type: IssueType): Record<string, string> {
  return Object.fromEntries(TYPE_FIELD_CONFIG[type].map((f) => [f.key, '']));
}

/**
 * Preserve user input when switching issue type — maps ## sections and shared field keys.
 */
export function migrateTypeFields(
  fromType: IssueType,
  toType: IssueType,
  fields: Record<string, string>,
): Record<string, string> {
  if (fromType === toType) return { ...fields };

  const description = buildDescriptionFromTypeFields(fromType, fields);
  const next = parseDescriptionToTypeFields(toType, description);

  for (const def of TYPE_FIELD_CONFIG[toType]) {
    const prev = (fields[def.key] ?? '').trim();
    if (prev && !(next[def.key] ?? '').trim()) {
      next[def.key] = fields[def.key];
    }
  }

  return next;
}

/** Build description markdown from dynamic type fields (excludes ac-target fields). */
export function buildDescriptionFromTypeFields(
  type: IssueType,
  fields: Record<string, string>,
): string {
  const parts: string[] = [];
  for (const def of TYPE_FIELD_CONFIG[type]) {
    if (def.target !== 'description') continue;
    const value = (fields[def.key] ?? '').trim();
    if (!value) continue;
    parts.push(`## ${def.label}\n${value}`);
  }
  return parts.join('\n\n');
}

/** Parse ## sections back into field keys when editing an existing bead. */
export function parseDescriptionToTypeFields(
  type: IssueType,
  description: string,
): Record<string, string> {
  const result = emptyTypeFields(type);
  if (!description.trim()) return result;

  for (const def of TYPE_FIELD_CONFIG[type]) {
    if (def.target !== 'description') continue;
    const re = new RegExp(`##\\s+${escapeRegExp(def.label)}\\s*\\n([\\s\\S]*?)(?=\\n##\\s|$)`, 'i');
    const match = description.match(re);
    if (match) result[def.key] = match[1].trim();
  }

  // Fallback: if no sections matched, put entire body in the primary description field
  const hasAny = TYPE_FIELD_CONFIG[type]
    .filter((d) => d.target === 'description')
    .some((d) => result[d.key]);
  if (!hasAny) {
    const primary = TYPE_FIELD_CONFIG[type].find((d) => d.target === 'description');
    if (primary) result[primary.key] = description.trim();
  }

  // Legacy epics: '## Child beads' used to be its own free-text field (pre lo-f4mx).
  // Fold the section into the description body (heading included) so saving an old
  // epic through the new form doesn't silently drop that text.
  if (type === 'epic' && hasAny) {
    const legacy = description.match(/##\s+Child beads\s*\n([\s\S]*?)(?=\n##\s|$)/i);
    if (legacy && legacy[1].trim()) {
      const body = result['description'] ?? '';
      result['description'] = `${body}${body ? '\n\n' : ''}## Child beads\n${legacy[1].trim()}`;
    }
  }

  return result;
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Append image markdown lines to a description body. */
export function appendImageMarkdown(body: string, imageLines: string[]): string {
  if (imageLines.length === 0) return body;
  return `${body}${body ? '\n\n' : ''}${imageLines.join('\n')}`;
}
