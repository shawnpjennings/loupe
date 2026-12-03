import type { RecentIssue } from './api';

/**
 * A candidate row in the SELECT BRATS picker. ("BRAT" = Loupe's name for a child
 * bead.) A candidate is either selectable (no parent, or already this epic's) or
 * shown disabled because it already belongs to a *different* epic — disabled, not
 * hidden, so the user understands why they can't pick it. (lo-xh97)
 */
export interface BratCandidate {
  issue: RecentIssue;
  selectable: boolean;
  /** The other epic this bead is already a child of, when not selectable. */
  parentedTo?: string;
}

export interface ComputeBratCandidatesArgs {
  issues: RecentIssue[];
  /** The epic the picker is adding children to. */
  epicId: string;
  /** IDs already known to be children of this epic (from the epic's Children list). */
  existingChildIds: string[];
  /** id+title search filter (same match as the issue filter bar / lo-63ok). */
  query: string;
}

/**
 * Build the SELECT BRATS candidate list:
 * - excludes the epic itself,
 * - excludes beads already children of this epic (by Children list or parent edge),
 * - excludes closed beads (you attach open work to an epic),
 * - applies the id+title search query,
 * - marks beads with a *different* parent as non-selectable (kept visible with the
 *   parent they belong to), everything else selectable.
 */
export function computeBratCandidates({
  issues,
  epicId,
  existingChildIds,
  query,
}: ComputeBratCandidatesArgs): BratCandidate[] {
  const childSet = new Set(existingChildIds);
  const q = query.trim().toLowerCase();
  const out: BratCandidate[] = [];

  for (const issue of issues) {
    if (issue.id === epicId) continue; // can't parent onto itself
    if (childSet.has(issue.id)) continue; // already this epic's child
    if (issue.parent_id === epicId) continue; // already this epic's child (by edge)
    if (issue.status === 'closed') continue; // open work only

    if (q) {
      const haystack = `${issue.id} ${issue.title}`.toLowerCase();
      if (!haystack.includes(q)) continue;
    }

    const parentedElsewhere = !!issue.parent_id && issue.parent_id !== epicId;
    out.push({
      issue,
      selectable: !parentedElsewhere,
      parentedTo: parentedElsewhere ? issue.parent_id : undefined,
    });
  }

  return out;
}
