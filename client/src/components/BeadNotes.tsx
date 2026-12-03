import { useLayoutEffect, useRef, useState } from 'react';
import { formLabelClass } from '../lib/formStyles';

/**
 * Read-only view of a bead's notes in the Detail editor (lo-ka66).
 *
 * Notes are where agents record evidence, decisions and close notes. The raw
 * text is shown as-is (newlines and markdown syntax preserved, no rendering),
 * bounded to a scroll box with an Expand toggle when it overflows. Renders
 * nothing for absent/blank notes. Deliberately not editable: replacing notes
 * has destroyed data before (lo-uoxg) — any editing must append via an
 * explicit action, in its own bead.
 */
export function BeadNotes({ notes }: { notes?: string }) {
  const bodyRef = useRef<HTMLPreElement>(null);
  const [expanded, setExpanded] = useState(false);
  const [overflows, setOverflows] = useState(false);
  const text = notes ?? '';
  const hasNotes = text.trim().length > 0;

  // Measure whether the collapsed box overflows (re-measured when the panel
  // resizes). While expanded the box has no max height, so keep the last answer.
  useLayoutEffect(() => {
    const el = bodyRef.current;
    if (!el || expanded) return;
    const measure = () => setOverflows(el.scrollHeight > el.clientHeight + 1);
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [text, expanded]);

  if (!hasNotes) return null;

  const lineCount = text.split('\n').length;

  return (
    <section data-testid="bead-editor-notes">
      <div className="flex items-baseline gap-2">
        <h3 className={formLabelClass}>Notes</h3>
        <span className="text-[10px] font-mono text-shell-muted">
          {lineCount} {lineCount === 1 ? 'line' : 'lines'} · read-only
        </span>
        {(overflows || expanded) && (
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="ml-auto text-[10px] font-mono text-shell-muted hover:text-loupe-accent uppercase tracking-wider"
            aria-expanded={expanded}
            data-testid="bead-editor-notes-toggle"
          >
            {expanded ? 'Collapse' : 'Expand'}
          </button>
        )}
      </div>
      <pre
        ref={bodyRef}
        tabIndex={0}
        aria-label="Bead notes (read-only)"
        className={`${expanded ? '' : 'max-h-48 overflow-y-auto'} w-full px-2 py-1.5 text-[11px] leading-relaxed font-mono text-shell-fg bg-loupe-bg border border-shell-border-soft rounded whitespace-pre-wrap break-words outline-none focus:border-loupe-accent`}
        data-testid="bead-editor-notes-body"
      >
        {text}
      </pre>
    </section>
  );
}
