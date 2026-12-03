/**
 * Label-shape normalization for issue lists (lo-357j).
 *
 * `bd list --json` omits the `labels` key entirely for a bead with zero labels,
 * and a Dolt `labels` row can in principle carry a NULL label. Consumers of
 * /api/issues/all read `labels` as `string[]`, so every path that produces the
 * list (Dolt fast path, bd fallback, cache) normalizes through here.
 */

/** Coerce any raw `labels` value to a string[] (missing/null/non-array → []). */
export function normalizeLabels(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter((l): l is string => typeof l === 'string');
}

/** Return the issue with `labels` guaranteed to be a string[]. */
export function withNormalizedLabels<T extends { labels?: unknown }>(
  issue: T,
): T & { labels: string[] } {
  return { ...issue, labels: normalizeLabels(issue.labels) };
}
