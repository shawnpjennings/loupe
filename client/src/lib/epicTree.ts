import type { RecentIssue } from './api';

export interface DottedIdParts {
  parent: string;
  suffix: number;
}

/**
 * Parse a bd dotted child ID into its parent + numeric suffix.
 * Uses longest-prefix match: 'lo-abc.1.2' → { parent: 'lo-abc.1', suffix: 2 }.
 * Returns null if the ID has no dotted suffix or the suffix is non-numeric.
 */
export function parseDottedId(id: string): DottedIdParts | null {
  const lastDot = id.lastIndexOf('.');
  if (lastDot === -1) return null;
  const suffixStr = id.slice(lastDot + 1);
  if (!/^\d+$/.test(suffixStr)) return null;
  return { parent: id.slice(0, lastDot), suffix: Number(suffixStr) };
}

/**
 * Comparator for sorting bead IDs by numeric dotted suffix.
 * Non-dotted IDs sort first (suffix treated as 0). Falls back to lex compare on tie.
 */
export function compareBySuffix(a: string, b: string): number {
  const aS = parseDottedId(a)?.suffix ?? 0;
  const bS = parseDottedId(b)?.suffix ?? 0;
  if (aS !== bS) return aS - bS;
  return a.localeCompare(b);
}

export interface EpicGroup {
  epic: RecentIssue;
  children: RecentIssue[];
}

export interface EpicTree {
  epics: EpicGroup[];
  loose: RecentIssue[];
}

/**
 * Group beads into { epics, loose }.
 * - A bead is an "epic" in this view if at least one other bead has a dotted ID
 *   pointing to it as parent. (issue_type is a hint but not authoritative — bd
 *   permits parent edges from non-epic types.)
 * - Children whose parent is not in the input go into `loose`.
 * - Epics are ordered by priority asc, then id asc. Children are ordered by
 *   numeric dotted suffix.
 */
export function buildEpicTree(issues: RecentIssue[]): EpicTree {
  const byId = new Map<string, RecentIssue>();
  for (const issue of issues) byId.set(issue.id, issue);

  const childrenByParent = new Map<string, RecentIssue[]>();
  const childIds = new Set<string>();

  for (const issue of issues) {
    // Prefer the authoritative parent edge the server resolves (real bd
    // parent-child dependency); fall back to dotted-ID inference. (lo-4g5f)
    const parentId = issue.parent_id ?? parseDottedId(issue.id)?.parent;
    if (!parentId) continue;
    if (!byId.has(parentId)) continue; // parent not in list — falls into `loose` below
    childIds.add(issue.id);
    const list = childrenByParent.get(parentId) ?? [];
    list.push(issue);
    childrenByParent.set(parentId, list);
  }

  const epicIds = new Set<string>([
    ...childrenByParent.keys(),
    ...issues.filter((i) => i.type === 'epic').map((i) => i.id),
  ]);

  const epics: EpicGroup[] = [];
  for (const epicId of epicIds) {
    const epic = byId.get(epicId);
    if (!epic) continue;
    const children = (childrenByParent.get(epicId) ?? []).sort((a, b) =>
      compareBySuffix(a.id, b.id),
    );
    epics.push({ epic, children });
  }

  epics.sort((a, b) => {
    const p = Number(a.epic.priority) - Number(b.epic.priority);
    if (p !== 0) return p;
    return a.epic.id.localeCompare(b.epic.id);
  });

  // childIds only contains beads whose parent IS present, so orphans are
  // automatically swept into `loose` here — no special-case needed.
  const loose = issues.filter((i) => !epicIds.has(i.id) && !childIds.has(i.id));

  return { epics, loose };
}
