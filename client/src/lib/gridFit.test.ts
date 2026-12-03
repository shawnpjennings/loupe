import { describe, expect, it } from 'vitest';
import { FILL_ROWS, GRID_MARGIN, GRID_PAD_Y, MIN_ROW_HEIGHT, fitRowHeight } from './gridFit';

/** Pixel height of a grid of `rows` rows at `rh` px per row. */
const gridHeight = (rows: number, rh: number) =>
  2 * GRID_PAD_Y + rows * rh + (rows - 1) * GRID_MARGIN;

describe('fitRowHeight [lo-dhrb, lo-ti8j]', () => {
  it('shrinks rows so the grid fits a short window (1280x720 Capture: 14 rows in ~560px)', () => {
    const rh = fitRowHeight(32, 14, 560);
    expect(rh).toBeLessThan(32);
    expect(gridHeight(14, rh)).toBeLessThanOrEqual(560);
    expect(gridHeight(14, rh + 1)).toBeGreaterThan(560);
  });

  it('grows rows so a default-height grid fills a tall window (lo-ti8j)', () => {
    const rh = fitRowHeight(32, 14, 1000);
    expect(rh).toBeGreaterThan(32);
    expect(gridHeight(14, rh)).toBeLessThanOrEqual(1000);
    expect(gridHeight(14, rh + 1)).toBeGreaterThan(1000);
  });

  it('fits taller grids (18-row Table/Kanban) to the window too', () => {
    const rh = fitRowHeight(32, 18, 900);
    expect(gridHeight(18, rh)).toBeLessThanOrEqual(900);
    expect(gridHeight(18, rh + 1)).toBeGreaterThan(900);
  });

  it(`sizes a grid shorter than ${FILL_ROWS} rows as a ${FILL_ROWS}-row grid, so it keeps its proportions`, () => {
    expect(fitRowHeight(32, 4, 1000)).toBe(fitRowHeight(32, FILL_ROWS, 1000));
  });

  it('stops shrinking at the floor (the grid scrolls past that)', () => {
    expect(fitRowHeight(32, 40, 300)).toBe(MIN_ROW_HEIGHT);
  });

  it('falls back to the design height before the container is measured or with no panels', () => {
    expect(fitRowHeight(32, 14, 0)).toBe(32);
    expect(fitRowHeight(32, 0, 600)).toBe(32);
  });
});
