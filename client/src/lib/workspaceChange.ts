/**
 * Should a workspace-change notification reset the capture state (open bead,
 * canvas slots, saved images, pending parent)? (lo-2u1p)
 *
 * The switcher reports the active workspace whenever it (re)loads — including
 * the very first load, which can land seconds after the user has already opened
 * a bead or pasted a screenshot. Only a REAL switch (a previously known
 * workspace that differs) may wipe that state.
 */
export function shouldResetOnWorkspaceChange(
  previousPath: string | null,
  nextPath: string,
): boolean {
  return previousPath !== null && previousPath !== nextPath;
}
