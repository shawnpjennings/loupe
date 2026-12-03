/**
 * Classify bd CLI error messages (lo-hy9v).
 *
 * bd's "that bead does not exist" wording varies by subcommand and version:
 *   bd show / update (1.0.x):  no issue found matching "<id>"
 *   bd show --json (stdout):   no issues found matching the provided IDs
 *   bd dep add:                resolving issue ID <id>: no issue found matching "<id>"
 *   bd delete --force:         issue <id> not found
 *   Loupe's bdShowJson:        Bead not found: <id>
 *   older bd:                  No issue found ...
 *
 * The routes used to test `includes('not found') || includes('No issue')`,
 * which was case-sensitive (missed 1.0's lowercase "no issue found matching",
 * so a deleted bead came back 503) and also too broad ("bd CLI not found",
 * "table not found: issues" are backend failures, not a missing bead).
 * Only bead/issue-shaped not-found phrases count.
 */
const BEAD_NOT_FOUND_PATTERNS: RegExp[] = [
  // "no issue found", "no issues found matching ..."
  /\bno issues? found\b/i,
  // "issue not found", "issue lo-abc not found", "Bead not found: lo-abc"
  /\b(?:issue|bead)(?:\s+[\w.-]+)?\s+not found\b/i,
  // older bd: "No issue with id ..." (not "no issue prefix configured")
  /\bno (?:issue|bead) with\b/i,
];

export function isBeadNotFoundError(message: string): boolean {
  return BEAD_NOT_FOUND_PATTERNS.some((re) => re.test(message));
}
