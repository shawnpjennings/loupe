import { useState, useCallback } from 'react';
import { formInputMonoClass } from '../../lib/formStyles';

interface LabelChipsProps {
  labels: string[];
  onChange: (labels: string[]) => void;
}

export function LabelChips({ labels, onChange }: LabelChipsProps) {
  const [inputValue, setInputValue] = useState('');

  const addLabel = useCallback(
    (label: string) => {
      const trimmed = label.trim().toLowerCase();
      if (trimmed && !labels.includes(trimmed)) {
        onChange([...labels, trimmed]);
      }
      setInputValue('');
    },
    [labels, onChange],
  );

  const removeLabel = useCallback(
    (label: string) => {
      onChange(labels.filter((l) => l !== label));
    },
    [labels, onChange],
  );

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' || e.key === ',') {
      e.preventDefault();
      addLabel(inputValue);
    }
    if (e.key === 'Backspace' && !inputValue && labels.length > 0) {
      removeLabel(labels[labels.length - 1]);
    }
  };

  const handleBlur = () => {
    if (inputValue.trim()) {
      addLabel(inputValue);
    }
  };

  return (
    <div data-testid="label-chips">
      {labels.length > 0 && (
        <div className="flex flex-wrap gap-1 mb-1.5">
          {labels.map((label) => (
            <span
              key={label}
              className="inline-flex items-center gap-1 px-2 py-0.5 text-xs font-mono bg-loupe-accent/20 text-loupe-accent rounded"
              data-testid={`label-chip-${label}`}
            >
              {label}
              <button
                onClick={() => removeLabel(label)}
                className="text-loupe-accent/60 hover:text-loupe-accent"
                aria-label={`Remove ${label}`}
                data-testid={`remove-label-${label}`}
              >
                x
              </button>
            </span>
          ))}
        </div>
      )}
      {/* Examples live inside the field as grey placeholder text, matching the
          Related Beads (BeadChips) pattern — no separate suggestion row below. */}
      <input
        type="text"
        value={inputValue}
        onChange={(e) => setInputValue(e.target.value)}
        onKeyDown={handleKeyDown}
        onBlur={handleBlur}
        placeholder="e.g. ui, mobile, a11y, agent-ready"
        className={formInputMonoClass}
        data-testid="label-input"
      />
    </div>
  );
}
