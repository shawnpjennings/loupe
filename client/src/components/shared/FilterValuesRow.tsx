/**
 * FilterValuesRow — the filter half of lo-xwj0, shown below the List's search
 * box. Lists the discrete values of the active sort dimension; each carries a
 * show/hide glyph (■ shown · □ hidden). Clicking the value or its glyph toggles
 * it. Reuses the .sort-row / .sort-opt glyph styling from the sort row.
 */
export type FilterValueOption = { value: string; label: string };

export type FilterValuesRowProps = {
  values: FilterValueOption[];
  /** Values currently hidden (dropped from the list). */
  hiddenValues: Set<string>;
  onToggle: (value: string) => void;
  className?: string;
  testId?: string;
};

export function FilterValuesRow({
  values,
  hiddenValues,
  onToggle,
  className,
  testId,
}: FilterValuesRowProps) {
  return (
    <div className={`sort-row ${className ?? ''}`} data-testid={testId}>
      {values.map((v) => {
        const shown = !hiddenValues.has(v.value);
        return (
          <span
            key={v.value}
            className="sort-opt"
            data-testid={testId ? `${testId}-opt-${v.value}` : undefined}
          >
            <button
              type="button"
              className="sort-opt__name"
              onClick={() => onToggle(v.value)}
              aria-pressed={shown}
              data-testid={testId ? `${testId}-name-${v.value}` : undefined}
            >
              {v.label}
            </button>
            <button
              type="button"
              className="sort-opt__glyph"
              data-state={shown ? 'shown' : 'hidden'}
              onClick={() => onToggle(v.value)}
              aria-label={`${shown ? 'Hide' : 'Show'} ${v.label}`}
              data-testid={testId ? `${testId}-glyph-${v.value}` : undefined}
            >
              <span className="sort-opt__shape" aria-hidden="true" />
            </button>
          </span>
        );
      })}
    </div>
  );
}

export default FilterValuesRow;
