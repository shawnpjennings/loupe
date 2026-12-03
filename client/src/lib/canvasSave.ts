/**
 * Should Create flatten + save the image currently on the canvas?
 *
 * The old rule was "only when nothing is saved yet" (`savedImages.length === 0`),
 * which used the collection as a proxy for "this image is already saved". That
 * proxy breaks as soon as `savedImages` is filled by anything other than the
 * active slot — a form upload, or an explicit save of a *different* slot — and
 * the annotated image on screen is then silently dropped on create (lo-2nxe).
 *
 * The honest question is per-slot: has THIS slot been saved already?
 */
export function shouldAutoSaveCanvas(args: {
  hasCanvasImage: boolean;
  activeSlotId: string | null;
  savedSlotIds: readonly string[];
}): boolean {
  const { hasCanvasImage, activeSlotId, savedSlotIds } = args;
  if (!hasCanvasImage || !activeSlotId) return false;
  return !savedSlotIds.includes(activeSlotId);
}

/**
 * Content signature of a slot's annotations at save time. A slot stays "saved"
 * only while its annotations still match this signature, so drawing after a
 * Ctrl+S marks it unsaved again (lo-8az5). Compared by content, not reference:
 * the canvas re-emits annotation arrays on slot switches.
 */
export function annotationsSignature(annotations: readonly unknown[]): string {
  return JSON.stringify(annotations);
}

interface SavedImage {
  path: string;
  markdownLink: string;
}

/**
 * Fold a save pass into the attached-image list (lo-8az5, Shawn: REPLACE on
 * re-save). A re-saved slot swaps its earlier file in place, keeping chip
 * order; a first-time save — or a re-save whose earlier chip the user already
 * removed — appends. Returns the full list plus the superseded paths to delete.
 */
export function mergeSavedImages(
  current: readonly SavedImage[],
  saves: readonly { previousPath?: string; result: SavedImage }[],
): { images: SavedImage[]; superseded: string[] } {
  const images = [...current];
  const superseded: string[] = [];
  for (const { previousPath, result } of saves) {
    const at = previousPath ? images.findIndex((img) => img.path === previousPath) : -1;
    if (at >= 0) images[at] = result;
    else images.push(result);
    if (previousPath) superseded.push(previousPath);
  }
  return { images, superseded };
}
