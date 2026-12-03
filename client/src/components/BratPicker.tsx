import { useState, useEffect, useMemo, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { listAllIssues, updateBead } from '../lib/api';
import type { RecentIssue } from '../lib/api';
import { computeBratCandidates } from '../lib/bratPicker';
import { StatusGlyph } from './shared/StatusGlyph';
import { BeadPopout } from './Sidebar/BeadPopout';
import { formInputClass } from '../lib/formStyles';

interface BratPickerProps {
  epicId: string;
  /** IDs already children of this epic (from the epic's Children list). */
  existingChildIds: string[];
  onClose: () => void;
  /** Called after one or more beads were successfully attached. */
  onAdded: () => void;
}

/**
 * SELECT BRATS modal — attach existing open beads as children ("BRATs") of an
 * epic. Searchable checkbox list; beads already parented to another epic are
 * shown disabled (with that epic) rather than hidden. Confirm re-parents each
 * checked bead via PUT /api/issues/:id { parent } (lo-xh97).
 */
export function BratPicker({ epicId, existingChildIds, onClose, onAdded }: BratPickerProps) {
  const [issues, setIssues] = useState<RecentIssue[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [checked, setChecked] = useState<Set<string>>(new Set());
  const [submitting, setSubmitting] = useState(false);
  const [addError, setAddError] = useState<string | null>(null);

  // Hover popout state
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [anchorRect, setAnchorRect] = useState<DOMRect | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setLoadError(null);
    listAllIssues()
      .then(({ issues: all }) => {
        if (!cancelled) setIssues(all);
      })
      .catch((err) => {
        if (!cancelled) setLoadError(err instanceof Error ? err.message : 'Failed to load beads');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Esc to close
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [onClose]);

  const candidates = useMemo(
    () => computeBratCandidates({ issues, epicId, existingChildIds, query }),
    [issues, epicId, existingChildIds, query],
  );

  const toggle = useCallback((id: string) => {
    setChecked((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const handleConfirm = useCallback(async () => {
    if (checked.size === 0) return;
    setSubmitting(true);
    setAddError(null);
    const failed: string[] = [];
    const reasons: string[] = [];
    for (const id of checked) {
      try {
        await updateBead(id, { parent: epicId });
      } catch (err) {
        failed.push(id);
        reasons.push(`${id}: ${err instanceof Error ? err.message : 'unknown error'}`);
      }
    }
    setSubmitting(false);
    if (failed.length > 0) {
      // Leave the failed rows checked so the user can retry.
      setChecked(new Set(failed));
      // bd's own reason, not just the id (lo-belz).
      setAddError(`Could not attach ${reasons.join('; ')}`);
      onAdded(); // some may have succeeded — refresh either way
      return;
    }
    window.dispatchEvent(new CustomEvent('loupe:issues-changed'));
    onAdded();
    onClose();
  }, [checked, epicId, onAdded, onClose]);

  const modal = (
    <div
      // z must clear the PanelShell grid panels, which take a bring-to-front
      // z-index that starts at 100 and climbs (and 200 while dragging). (lo-xh97)
      className="fixed inset-0 z-[1000] flex items-center justify-center bg-black/60"
      onClick={onClose}
      data-testid="brat-picker-overlay"
    >
      <div
        className="flex flex-col w-full max-w-md mx-4 max-h-[80vh] bg-loupe-surface border border-loupe-border rounded-lg shadow-xl"
        onClick={(e) => e.stopPropagation()}
        data-testid="brat-picker"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-loupe-border">
          <h2 className="text-sm font-body text-loupe-text uppercase tracking-wider">
            Select Children for <span className="font-mono text-loupe-accent">{epicId}</span>
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="text-loupe-muted hover:text-loupe-text text-lg leading-none"
            aria-label="Close"
            data-testid="brat-picker-close"
          >
            ✕
          </button>
        </div>

        {/* Search */}
        <div className="px-4 pt-3">
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search beads by id or title…"
            className={formInputClass}
            data-testid="brat-picker-search"
            autoFocus
          />
        </div>

        {/* List */}
        <div className="flex-1 overflow-y-auto px-4 py-3 min-h-[8rem]">
          {loading && (
            <p className="text-xs font-body text-loupe-muted text-center py-6">Loading beads…</p>
          )}
          {loadError && (
            <p
              className="text-xs font-body text-priority-critical text-center py-6"
              data-testid="brat-picker-error"
            >
              {loadError}
            </p>
          )}
          {!loading && !loadError && candidates.length === 0 && (
            <p
              className="text-xs font-body text-loupe-muted text-center py-6"
              data-testid="brat-picker-empty"
            >
              No unparented beads to add.
            </p>
          )}
          {!loading && !loadError && candidates.length > 0 && (
            <ul className="space-y-1">
              {candidates.map(({ issue, selectable, parentedTo }) => {
                const isChecked = checked.has(issue.id);
                return (
                  <li key={issue.id}>
                    <label
                      className={`flex items-center gap-2 px-2 py-1.5 rounded border transition-colors ${
                        selectable
                          ? `cursor-pointer ${
                              isChecked
                                ? 'border-loupe-accent bg-loupe-accent/10'
                                : 'border-loupe-border hover:border-loupe-accent/50'
                            }`
                          : 'border-loupe-border/40 opacity-50 cursor-not-allowed'
                      }`}
                      data-testid={`brat-candidate-${issue.id}`}
                      onMouseEnter={(e) => {
                        setHoveredId(issue.id);
                        setAnchorRect(e.currentTarget.getBoundingClientRect());
                      }}
                      onMouseLeave={() => setHoveredId(null)}
                    >
                      <input
                        type="checkbox"
                        checked={isChecked}
                        disabled={!selectable}
                        onChange={() => toggle(issue.id)}
                        className="accent-loupe-accent"
                        data-testid={`brat-checkbox-${issue.id}`}
                      />
                      <StatusGlyph status={issue.status} size={12} />
                      <span className="font-mono text-[10px] text-loupe-accent shrink-0">
                        {issue.id}
                      </span>
                      <span className="text-xs font-body text-loupe-text truncate">
                        {issue.title}
                      </span>
                      {!selectable && parentedTo && (
                        <span
                          className="ml-auto text-[9px] font-mono text-loupe-muted shrink-0"
                          data-testid={`brat-parented-${issue.id}`}
                        >
                          child of {parentedTo}
                        </span>
                      )}
                    </label>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {/* Footer */}
        <div className="px-4 py-3 border-t border-loupe-border flex flex-col gap-2">
          {addError && (
            <p
              className="text-xs font-body text-priority-critical"
              data-testid="brat-picker-add-error"
            >
              {addError}
            </p>
          )}
          <button
            type="button"
            onClick={() => void handleConfirm()}
            disabled={checked.size === 0 || submitting}
            className="w-full py-2 bg-loupe-accent text-loupe-bg text-sm font-body font-medium rounded hover:opacity-90 transition-opacity disabled:opacity-50 uppercase tracking-wider"
            data-testid="brat-picker-confirm"
          >
            {submitting
              ? 'Attaching…'
              : `Add ${checked.size} Child${checked.size === 1 ? '' : 'ren'}`}
          </button>
        </div>
      </div>

      {hoveredId && (
        <BeadPopout
          beadId={hoveredId}
          anchorRect={anchorRect}
          onDismiss={() => setHoveredId(null)}
        />
      )}
    </div>
  );

  return createPortal(modal, document.body);
}
