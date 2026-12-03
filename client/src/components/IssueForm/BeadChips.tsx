import { useState, useCallback } from 'react';
import { formInputMonoClass } from '../../lib/formStyles';

interface BeadChipsProps {
  beadIds: string[];
  onChange: (beadIds: string[]) => void;
  /** Override the input's testid/placeholder so the component can serve fields
   *  other than Related Beads (e.g. the child-beads field, lo-f4mx). */
  inputTestId?: string;
  placeholder?: string;
  chipTestIdPrefix?: string;
  removeTestIdPrefix?: string;
}

export function BeadChips({
  beadIds,
  onChange,
  inputTestId = 'related-beads',
  placeholder = 'e.g. lo-a1b2, lo-c3d4',
  chipTestIdPrefix = 'bead-chip',
  removeTestIdPrefix = 'remove-bead',
}: BeadChipsProps) {
  const [inputValue, setInputValue] = useState('');

  const addBeadIds = useCallback(
    (raw: string) => {
      const ids = raw
        .split(/[,\s]+/)
        .map((s) => s.trim())
        .filter(Boolean);
      if (ids.length === 0) {
        setInputValue('');
        return;
      }
      const unique = [...new Set([...beadIds, ...ids])];
      onChange(unique);
      setInputValue('');
    },
    [beadIds, onChange],
  );

  const removeBeadId = useCallback(
    (id: string) => {
      onChange(beadIds.filter((b) => b !== id));
    },
    [beadIds, onChange],
  );

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' || e.key === ',') {
      e.preventDefault();
      addBeadIds(inputValue);
    }
    if (e.key === 'Backspace' && !inputValue && beadIds.length > 0) {
      removeBeadId(beadIds[beadIds.length - 1]);
    }
  };

  const handleBlur = () => {
    if (inputValue.trim()) {
      addBeadIds(inputValue);
    }
  };

  return (
    <div data-testid={inputTestId === 'related-beads' ? 'bead-chips' : `${inputTestId}-chips`}>
      {beadIds.length > 0 && (
        <div className="flex flex-wrap gap-1 mb-1.5">
          {beadIds.map((id) => (
            <span
              key={id}
              className="inline-flex items-center gap-1 px-2 py-0.5 text-xs font-mono bg-loupe-accent/20 text-loupe-accent rounded"
              data-testid={`${chipTestIdPrefix}-${id}`}
            >
              {id}
              <button
                onClick={() => removeBeadId(id)}
                className="text-loupe-accent/60 hover:text-loupe-accent"
                aria-label={`Remove ${id}`}
                data-testid={`${removeTestIdPrefix}-${id}`}
              >
                x
              </button>
            </span>
          ))}
        </div>
      )}
      <input
        type="text"
        value={inputValue}
        onChange={(e) => setInputValue(e.target.value)}
        onKeyDown={handleKeyDown}
        onBlur={handleBlur}
        placeholder={placeholder}
        className={formInputMonoClass}
        data-testid={inputTestId}
      />
    </div>
  );
}
