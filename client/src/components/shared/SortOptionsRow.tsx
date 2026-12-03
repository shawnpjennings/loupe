/**
 * SortOptionsRow — the inline sort/column control from lo-xwj0. Replaces the
 * SORT/FILTER SegDropdowns. Each dimension shows ONE self-describing glyph:
 *
 *   ▢  not the sort · column hidden
 *   ■  not the sort · column shown
 *   ▼  this IS the sort, descending
 *   ▲  this IS the sort, ascending
 *
 * Only one triangle exists at a time (the active sort + direction).
 * - Click the NAME  → make it the sort (▼); click again → flip direction (▲).
 * - Click the GLYPH → toggle that column's visibility (▢↔■); on the active sort
 *   it flips the direction instead.
 *
 * Column visibility (▢/■) is remembered independently of the sort, so switching
 * the sort away restores each dimension's prior shown/hidden state.
 */
export type SortGlyphOption<T extends string> = {
  value: T;
  label: string;
  /** Grouping dimension with no real column (EPIC): glyph is informational. */
  noColumn?: boolean;
};

export type SortOptionsRowProps<T extends string> = {
  options: readonly SortGlyphOption<T>[];
  sortField: T;
  sortDir: 'asc' | 'desc';
  colVis: Partial<Record<T, boolean>>;
  /** Select this dimension as the sort, or flip direction if already active. */
  onSort: (field: T) => void;
  /** Toggle this dimension's column visibility (▢↔■). */
  onToggleCol: (field: T) => void;
  className?: string;
  testId?: string;
};

export function SortOptionsRow<T extends string>({
  options,
  sortField,
  sortDir,
  colVis,
  onSort,
  onToggleCol,
  className,
  testId,
}: SortOptionsRowProps<T>) {
  return (
    <div className={`sort-row ${className ?? ''}`} data-testid={testId}>
      {options.map((opt) => {
        const active = opt.value === sortField;
        const shown = colVis[opt.value] !== false;
        // Shape is drawn in CSS (not a font glyph) so every state is the same
        // height and vertically centered: hidden=outlined □, shown=filled ■,
        // asc=▲, desc=▼ (lo-xwj0).
        const glyphState = active
          ? sortDir === 'asc'
            ? 'asc'
            : 'desc'
          : shown
            ? 'shown'
            : 'hidden';
        return (
          <span
            key={opt.value}
            className={`sort-opt${active ? ' active' : ''}`}
            data-testid={testId ? `${testId}-opt-${opt.value}` : undefined}
          >
            <button
              type="button"
              className="sort-opt__name"
              onClick={() => onSort(opt.value)}
              aria-pressed={active}
              data-testid={testId ? `${testId}-name-${opt.value}` : undefined}
            >
              {opt.label}
            </button>
            {/* A grouping dim with no column (EPIC) has nothing to show/hide, so no
                visibility square — only the ▲/▼ direction glyph while it's the
                active sort (lo-cota). */}
            {(!opt.noColumn || active) && (
              <button
                type="button"
                className="sort-opt__glyph"
                data-state={glyphState}
                onClick={() => (active ? onSort(opt.value) : onToggleCol(opt.value))}
                aria-label={
                  active
                    ? `Flip ${opt.label} sort direction`
                    : `${shown ? 'Hide' : 'Show'} ${opt.label} column`
                }
                data-testid={testId ? `${testId}-glyph-${opt.value}` : undefined}
              >
                <span className="sort-opt__shape" aria-hidden="true" />
              </button>
            )}
          </span>
        );
      })}
    </div>
  );
}

export default SortOptionsRow;
