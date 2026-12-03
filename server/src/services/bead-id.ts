/**
 * Bead id validation for routes that run destructive bd commands (delete, move).
 *
 * bd ids are `<prefix>-<hash>` with optional dotted child suffixes:
 *   lo-abc, still-here-bos (hyphenated prefix), lo-3naj.4, lo-x.1.2 (nested child).
 * The check exists so an id can never be read by bd as a flag ("--all") or carry
 * anything but id characters. It must accept every id bd produces (lo-sy32:
 * the old /^\w+-[a-z0-9]+$/ rejected hyphenated prefixes and child ids).
 */
const BEAD_ID_RE = /^[A-Za-z0-9_]+(?:-[A-Za-z0-9_]+)*-[A-Za-z0-9]+(?:\.\d+)*$/;

export function isValidBeadId(id: unknown): id is string {
  return typeof id === 'string' && id.length <= 200 && BEAD_ID_RE.test(id);
}
