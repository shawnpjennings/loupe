/**
 * Extract the first markdown image link path from a bead description.
 * Returns the path portion of the first match, or null if no images present.
 */
export function extractThumbnailUrl(description: string): string | null {
  if (!description) return null;

  // Match standard markdown image: ![alt](path)
  // Also handles quoted paths: ![alt]("path with spaces")
  const match = description.match(/!\[.*?\]\(["']?([^)"'\s]+)["']?\)/);
  return match ? match[1] : null;
}
