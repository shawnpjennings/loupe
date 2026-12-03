/** Grid gutter and vertical container padding (px) — RGL's margin / containerPadding. */
export const GRID_MARGIN = 12;
export const GRID_PAD_Y = 24;
/** Rows never shrink below this to fit a short window; past it the grid scrolls. */
export const MIN_ROW_HEIGHT = 16;
/**
 * The grid is always at least this many rows tall on screen (lo-ti8j): rows are
 * sized so FILL_ROWS of them fill the space between the header and the footer.
 * Every default view is at least this tall, so defaults fill the window; a grid
 * whose panels end above row FILL_ROWS keeps its proportions instead of being
 * stretched (resizing the tallest panel shorter still shows as shorter).
 */
export const FILL_ROWS = 14;

/**
 * Row height that makes the grid fill `available` px (lo-dhrb, lo-ti8j): the
 * grid is fitted as max(rows, FILL_ROWS) rows, so rows grow on a tall window and
 * shrink on a short one — no panel runs under the app footer, and no empty band
 * is left above it. `rowHeight` is the fallback before the container is measured.
 */
export function fitRowHeight(rowHeight: number, rows: number, available: number): number {
  if (rows <= 0 || available <= 0) return rowHeight;
  const n = Math.max(rows, FILL_ROWS);
  const fit = Math.floor((available - 2 * GRID_PAD_Y - (n - 1) * GRID_MARGIN) / n);
  return Math.max(MIN_ROW_HEIGHT, fit);
}
