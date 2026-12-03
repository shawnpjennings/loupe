import { useState, useCallback, useEffect, useRef } from 'react';
import { formInputClass, formLabelClass } from '../../lib/formStyles';
import { PrioritySelector } from './PrioritySelector';
import { LabelChips } from './LabelChips';
import { BeadChips } from './BeadChips';
import { ScreenshotChips } from './ScreenshotChips';
import { TypeIconGrid } from './TypeIconGrid';
import { DynamicTypeFields } from './DynamicTypeFields';
import { AcceptanceCriteriaBuilder } from './AcceptanceCriteriaBuilder';
import {
  ISSUE_TYPES,
  emptyTypeFields,
  buildDescriptionFromTypeFields,
  parseDescriptionToTypeFields,
  migrateTypeFields,
  type IssueType,
} from './typeFields';
import {
  DEFAULT_NEW_AC_STATE,
  parseAc,
  serializeAc,
  isAcEmpty,
  type AcState,
} from '../../lib/acBuilder';
import { createIssue, deleteIssue, exportBead, updateBead } from '../../lib/api';
import { useDraftAutosave } from '../../hooks/useDraftAutosave';
import { DraftBanner } from '../DraftBanner';

export interface CreatedBead {
  id: string;
  title: string;
  url?: string;
  /** Deletes the just-created bead and resets the form's Created state (lo-f9v8). */
  undo?: () => Promise<void>;
}

interface IssueFormProps {
  savedImages: { path: string; markdownLink: string }[];
  onBeadCreated?: (bead: CreatedBead) => void;
  onBeadCreateError?: (message: string) => void;
  onNewIssue?: () => void;
  stageRef?: React.RefObject<unknown>;
  workspaceRoot?: string;
  hasUnsavedCanvasImage?: boolean;
  /** Flattens every unsaved canvas slot on Create (lo-eg78); resolves to the FULL attached-image
   *  list after the pass — re-saved slots replace their earlier file (lo-8az5). */
  onSaveImages?: () => Promise<{ path: string; markdownLink: string }[]>;
  onRemoveImage?: (index: number) => void;
  onDirtyChange?: (dirty: boolean) => void;
  onEditBead?: (beadId: string) => void;
  /** Cancels any pending post-creation form reset so a deliberate "new related bead" keeps its state. */
  onNewRelatedBead?: () => void;
  /** When set, the created bead is pre-linked to this epic as its parent (CREATE BRAT, lo-xh97). */
  parentId?: string;
}

export function IssueForm({
  savedImages,
  onBeadCreated,
  onBeadCreateError,
  onNewIssue,
  stageRef: externalStageRef,
  workspaceRoot = '',
  hasUnsavedCanvasImage = false,
  onSaveImages,
  onRemoveImage,
  onDirtyChange,
  onEditBead,
  onNewRelatedBead,
  parentId,
}: IssueFormProps) {
  const fallbackStageRef = useRef<unknown>(null);
  const stageRef = externalStageRef ?? fallbackStageRef;
  const uploadInputRef = useRef<HTMLInputElement>(null);
  const titleInputRef = useRef<HTMLInputElement>(null);
  // Most recent canvas annotation number, surfaced as a "#N" context chip (lo-kvc).
  const [annotationNumber, setAnnotationNumber] = useState<number | null>(null);
  const [title, setTitle] = useState('');
  const [priority, setPriority] = useState(2);
  const [issueType, setIssueType] = useState<IssueType>('bug');
  const [typeFields, setTypeFields] = useState<Record<string, string>>(() =>
    emptyTypeFields('bug'),
  );
  const [labels, setLabels] = useState<string[]>([]);
  const [relatedBeads, setRelatedBeads] = useState<string[]>([]);
  // Structured child linking for new epics (lo-f4mx) — linked after create,
  // once the epic id exists.
  const [childBeads, setChildBeads] = useState<string[]>([]);
  const [acState, setAcState] = useState<AcState>(DEFAULT_NEW_AC_STATE);
  const [titleError, setTitleError] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [createdBead, setCreatedBead] = useState<CreatedBead | null>(null);

  const descriptionBody = buildDescriptionFromTypeFields(issueType, typeFields);
  const acBody = serializeAc(acState);
  const defaultAcBody = serializeAc(DEFAULT_NEW_AC_STATE);

  // Report dirty state to parent
  useEffect(() => {
    const hasContent =
      title.trim().length > 0 ||
      descriptionBody.trim().length > 0 ||
      (!isAcEmpty(acState) && acBody.trim() !== defaultAcBody.trim());
    onDirtyChange?.(hasContent);
  }, [title, descriptionBody, acBody, acState, defaultAcBody, onDirtyChange]);

  // Draft autosave (serializes type-driven fields into description/ac slots)
  const { draft, restoreDraft, dismissDraft, clearDraft } = useDraftAutosave({
    title,
    priority,
    issueType,
    description: descriptionBody,
    ac: acBody,
    labels,
    relatedBeads,
    stageRef,
    workspaceRoot,
  });

  const handleRestoreDraft = useCallback(() => {
    const restored = restoreDraft();
    if (!restored) return;
    setTitle(restored.title);
    setPriority(restored.priority);
    const restoredType = (ISSUE_TYPES as readonly string[]).includes(restored.issueType)
      ? (restored.issueType as IssueType)
      : 'bug';
    setIssueType(restoredType);
    setTypeFields(parseDescriptionToTypeFields(restoredType, restored.description ?? ''));
    setAcState(restored.ac ? parseAc(restored.ac) : DEFAULT_NEW_AC_STATE);
    setLabels(restored.labels);
    setRelatedBeads(restored.relatedBeads ?? []);
  }, [restoreDraft]);

  const undoCreate = useCallback(async (id: string) => {
    setCreatedBead(null);
    try {
      await deleteIssue(id);
      window.dispatchEvent(new CustomEvent('loupe:issues-changed'));
    } catch {
      // eslint-disable-next-line no-console
      console.error('Failed to undo bead creation');
    }
  }, []);

  const handleSubmit = useCallback(async () => {
    if (!title.trim()) {
      setTitleError(true);
      return;
    }
    setTitleError(false);
    setSubmitError(null);
    setIsSubmitting(true);

    try {
      // Auto-save every canvas slot that hasn't been flattened to disk yet —
      // keyed per slot, so an upload or an already-saved sibling can't suppress
      // it (lo-2nxe), and inactive slots aren't dropped (lo-eg78).
      // onSaveImages returns the FULL attached list after the pass: a slot
      // re-saved after more annotation replaces its earlier file, so the
      // savedImages prop can still hold the superseded link (lo-8az5).
      let attached = savedImages;
      if (hasUnsavedCanvasImage && onSaveImages) {
        attached = await onSaveImages();
      }

      const imageLinks = attached.map((img) => img.markdownLink);
      let desc = descriptionBody;
      if (imageLinks.length > 0) {
        desc = `${desc}${desc ? '\n\n' : ''}${imageLinks.join('\n')}`;
      }
      const ac = acBody.trim() || undefined;

      const hasScreenshot = attached.length > 0;
      const finalLabels = [...labels];
      if (hasScreenshot && !finalLabels.includes('has-screenshot')) {
        finalLabels.push('has-screenshot');
      }

      const result = await createIssue({
        title: title.trim(),
        description: desc,
        type: issueType,
        priority,
        labels: finalLabels.length > 0 ? finalLabels : undefined,
        acceptance_criteria: ac,
        related: relatedBeads.length > 0 ? relatedBeads : undefined,
        parent: parentId,
        hasScreenshot,
      });

      // Link queued child beads now that the epic id exists (lo-f4mx).
      // Failures surface as a submit error but don't undo the created bead.
      if (issueType === 'epic' && childBeads.length > 0) {
        const failed: string[] = [];
        for (const childId of childBeads) {
          try {
            await updateBead(childId, { parent: result.id });
          } catch {
            failed.push(childId);
          }
        }
        if (failed.length > 0) {
          setSubmitError(`Bead created, but could not link child bead(s): ${failed.join(', ')}`);
        }
      }
      setChildBeads([]);

      // Undo lives on the app-level CREATED toast now — one toast, not two
      // stacked in the same corner (lo-f9v8).
      const bead: CreatedBead = {
        id: result.id,
        title: result.title,
        undo: () => undoCreate(result.id),
      };
      setCreatedBead(bead);
      onBeadCreated?.(bead);
      window.dispatchEvent(new CustomEvent('loupe:issues-changed'));
      clearDraft();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unknown error';
      const errorMsg =
        msg === 'Failed to create issue'
          ? 'Failed to create bead. Check that the Dolt server is running and the workspace is initialized.'
          : msg;
      setSubmitError(errorMsg);
      onBeadCreateError?.(errorMsg);
      // eslint-disable-next-line no-console
      console.error('Failed to create bead:', err);
    } finally {
      setIsSubmitting(false);
    }
  }, [
    title,
    descriptionBody,
    acBody,
    issueType,
    priority,
    labels,
    relatedBeads,
    childBeads,
    savedImages,
    hasUnsavedCanvasImage,
    onSaveImages,
    onBeadCreated,
    onBeadCreateError,
    clearDraft,
    parentId,
    undoCreate,
  ]);

  const handleTypeChange = useCallback(
    (t: IssueType) => {
      if (t === issueType) return;
      setTypeFields(migrateTypeFields(issueType, t, typeFields));
      setIssueType(t);
    },
    [issueType, typeFields],
  );

  const handleTypeFieldChange = useCallback((key: string, value: string) => {
    setTypeFields((prev) => ({ ...prev, [key]: value }));
  }, []);

  const resetForm = useCallback(() => {
    setTitle('');
    setTypeFields(emptyTypeFields('bug'));
    setLabels([]);
    setRelatedBeads([]);
    setAcState(DEFAULT_NEW_AC_STATE);
    setIssueType('bug');
    setPriority(2);
    setAnnotationNumber(null);
  }, []);

  const handleNewIssue = useCallback(() => {
    setCreatedBead(null);
    resetForm();
    onNewIssue?.();
  }, [onNewIssue, resetForm]);

  const handleNewRelatedBead = useCallback(() => {
    if (!createdBead) return;
    const related = [createdBead.id, ...relatedBeads];
    const uniqueRelated = [...new Set(related)];
    // Cancel the pending post-creation auto-reset; otherwise its delayed
    // formResetKey bump remounts this form ~5s later and wipes relatedBeads.
    // onNewRelatedBead also clears the canvas so the related bead starts fresh
    // and the prior image isn't re-attached to it (lo-odpp, decision B). The
    // related link below survives because the form isn't remounted.
    onNewRelatedBead?.();
    setCreatedBead(null);
    resetForm();
    setRelatedBeads(uniqueRelated);
  }, [createdBead, relatedBeads, resetForm, onNewRelatedBead]);

  // CREATE ANOTHER BRAT: clear the success screen and reset the form for the next
  // child. parentId comes from props (App keeps pendingParentId) so the next bead
  // stays linked to the same epic. Cancel the pending auto-reset so it can't
  // remount us mid-entry. (lo-xh97)
  const handleCreateAnotherBrat = useCallback(() => {
    onNewRelatedBead?.();
    setCreatedBead(null);
    resetForm();
  }, [onNewRelatedBead, resetForm]);

  const handleBackToEpic = useCallback(() => {
    if (!parentId) return;
    window.dispatchEvent(new CustomEvent('loupe:select-bead', { detail: { id: parentId } }));
  }, [parentId]);

  // Upload Screenshot puts the file on the canvas, like a paste or the canvas's own
  // Upload button. Nothing is written to disk until Create, which saves the
  // (annotated) canvas image once. Saving the raw file here as well left two
  // files per screenshot in the user's repo (lo-sacp).
  const handleFileUpload = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== 'string') return;
      window.dispatchEvent(
        new CustomEvent('loupe:canvas-image', { detail: { dataUrl: reader.result } }),
      );
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  }, []);

  // Ctrl+Enter to submit
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
        e.preventDefault();
        handleSubmit();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handleSubmit]);

  // lo-kvc: when a numbered region is drawn on the canvas, surface its number as
  // context and focus the title so the user can describe it immediately.
  useEffect(() => {
    const handleAnnotation = (e: Event) => {
      const detail = (e as CustomEvent<{ number: number }>).detail;
      if (typeof detail?.number === 'number') {
        setAnnotationNumber(detail.number);
        titleInputRef.current?.focus();
      }
    };
    window.addEventListener('loupe:annotation-created', handleAnnotation);
    return () => window.removeEventListener('loupe:annotation-created', handleAnnotation);
  }, []);

  const handleCopyId = useCallback(() => {
    if (!createdBead) return;
    navigator.clipboard.writeText(createdBead.id).catch(() => {});
  }, [createdBead]);

  // Show success state after bead creation
  if (createdBead) {
    return (
      <div
        className="p-4 flex flex-col items-center justify-center h-full gap-6"
        data-testid="bead-created"
      >
        <div className="text-center">
          <div className="text-4xl mb-4">&#x2713;</div>
          <p className="text-lg font-body text-loupe-text mb-1">Created</p>
          <p className="text-2xl font-mono text-loupe-accent" data-testid="created-bead-id">
            {createdBead.id}
          </p>
          <p className="text-xs font-body text-loupe-muted mt-2 max-w-60 truncate">
            {createdBead.title}
          </p>
        </div>
        {parentId && (
          <p className="text-xs font-body text-loupe-muted" data-testid="brat-created-parent">
            BRAT of <span className="font-mono text-loupe-accent">{parentId}</span>
          </p>
        )}
        <div className="flex flex-col gap-2 w-full max-w-48">
          {parentId && (
            <>
              <button
                onClick={handleCreateAnotherBrat}
                className="px-4 py-2 text-sm font-body bg-loupe-accent text-loupe-bg rounded hover:opacity-90 transition-opacity font-medium uppercase tracking-wider"
                data-testid="create-another-brat"
              >
                + Create Another Brat
              </button>
              <button
                onClick={handleBackToEpic}
                className="px-4 py-2 text-sm font-body bg-loupe-bg border border-loupe-accent rounded hover:bg-loupe-accent hover:text-loupe-bg transition-colors text-loupe-accent uppercase tracking-wider"
                data-testid="back-to-epic"
              >
                ← Back to Epic
              </button>
            </>
          )}
          <button
            onClick={handleCopyId}
            className="px-4 py-2 text-sm font-mono bg-loupe-bg border border-loupe-border rounded hover:border-loupe-accent transition-colors text-loupe-text uppercase tracking-wider"
            data-testid="copy-bead-id"
          >
            Copy ID
          </button>
          <button
            onClick={async () => {
              try {
                const result = await exportBead(createdBead.id);
                window.open(result.previewUrl, '_blank');
              } catch {
                /* silent */
              }
            }}
            className="px-4 py-2 text-sm font-body bg-loupe-bg border border-loupe-border rounded hover:border-loupe-accent transition-colors text-loupe-text uppercase tracking-wider"
            data-testid="export-bead"
          >
            ↗ Share HTML
          </button>
          {createdBead.url && (
            <a
              href={createdBead.url}
              target="_blank"
              rel="noopener noreferrer"
              className="px-4 py-2 text-sm font-body bg-loupe-bg border border-loupe-border rounded hover:border-loupe-accent transition-colors text-loupe-text text-center uppercase tracking-wider"
              data-testid="open-beads-ui"
            >
              Open in beads-ui
            </a>
          )}
          <button
            onClick={handleNewRelatedBead}
            className="px-4 py-2 text-sm font-body bg-loupe-accent text-loupe-bg rounded hover:opacity-90 transition-opacity font-medium uppercase tracking-wider"
            data-testid="new-related-bead"
          >
            New Related Bead
          </button>
          <button
            onClick={handleNewIssue}
            className="px-4 py-2 text-sm font-body bg-loupe-bg border border-loupe-border rounded hover:border-loupe-accent transition-colors text-loupe-text uppercase tracking-wider"
            data-testid="new-issue"
          >
            New Issue
          </button>
          {onEditBead && (
            <button
              onClick={() => onEditBead(createdBead.id)}
              className="px-4 py-2 text-sm font-body bg-loupe-bg border border-loupe-accent rounded hover:bg-loupe-accent hover:text-loupe-bg transition-colors text-loupe-accent font-medium uppercase tracking-wider"
              data-testid="edit-bead"
            >
              Edit Bead
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div
      className="p-4 flex flex-col gap-3 h-full overflow-y-auto scrollbar-hidden"
      data-testid="issue-form"
    >
      {draft && (
        <DraftBanner
          savedAt={draft.savedAt}
          onRestore={handleRestoreDraft}
          onDismiss={dismissDraft}
        />
      )}

      {parentId && (
        <div
          className="flex items-center gap-2 px-2 py-1.5 rounded border border-loupe-accent/40 bg-loupe-accent/5 text-xs font-body text-loupe-text"
          data-testid="brat-parent-hint"
        >
          <span>↑</span>
          <span className="text-loupe-muted">Parent epic:</span>
          <span className="font-mono text-loupe-accent">{parentId}</span>
        </div>
      )}

      {/* Title */}
      <div>
        <label className={`${formLabelClass} flex items-center gap-2`}>
          <span>
            Title <span className="text-loupe-accent">*</span>
          </span>
          {annotationNumber !== null && (
            <span
              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-mono text-loupe-accent border border-loupe-accent/40 bg-loupe-accent/5"
              data-testid="annotation-context"
            >
              #{annotationNumber} annotation
            </span>
          )}
        </label>
        <input
          ref={titleInputRef}
          type="text"
          value={title}
          onChange={(e) => {
            setTitle(e.target.value.slice(0, 120));
            if (titleError) setTitleError(false);
          }}
          placeholder="Brief description of the issue"
          className={`${formInputClass} ${titleError ? 'border-priority-critical' : ''}`}
          maxLength={120}
          autoFocus
          data-testid="issue-title"
        />
        <div className="flex justify-between mt-0.5">
          {titleError && (
            <span className="text-[10px] text-priority-critical" data-testid="title-error">
              Title is required
            </span>
          )}
          <span className="text-[10px] text-loupe-muted/50 ml-auto" data-testid="title-count">
            {title.length}/120
          </span>
        </div>
      </div>

      {/* Type — icon grid drives dynamic fields (lo-8vt8) */}
      <div>
        <TypeIconGrid value={issueType} onChange={handleTypeChange} />
      </div>

      <DynamicTypeFields
        issueType={issueType}
        fields={typeFields}
        onChange={handleTypeFieldChange}
      />

      {/* Add Child Beads — structured linking for new epics, linked after create
          once the epic id exists (lo-f4mx). */}
      {issueType === 'epic' && (
        <div>
          <label className={formLabelClass}>Add Child Beads</label>
          <BeadChips
            beadIds={childBeads}
            onChange={setChildBeads}
            inputTestId="child-beads"
            placeholder="e.g. lo-a1b2 — linked as children on create"
            chipTestIdPrefix="child-bead-chip"
            removeTestIdPrefix="remove-child-bead"
          />
        </div>
      )}

      {/* Acceptance Criteria (structured → acceptance_criteria, lo-9skm) */}
      <AcceptanceCriteriaBuilder value={acState} onChange={setAcState} />

      {/* Priority */}
      <div>
        <label className={formLabelClass}>Priority</label>
        <PrioritySelector value={priority} onChange={setPriority} />
      </div>

      {/* Labels */}
      <div>
        <label className={formLabelClass}>Labels</label>
        <LabelChips labels={labels} onChange={setLabels} />
      </div>

      {/* Related Beads */}
      <div>
        <label className={formLabelClass}>Related Beads</label>
        <BeadChips beadIds={relatedBeads} onChange={setRelatedBeads} />
      </div>

      {/* Images strip + upload */}
      <div>
        <label className={formLabelClass}>Screenshots</label>
        <ScreenshotChips images={savedImages} onRemove={onRemoveImage} />
        {hasUnsavedCanvasImage && (
          <p
            className="text-[11px] font-body text-shell-muted mb-1.5"
            data-testid="pending-canvas-screenshot"
          >
            The canvas screenshot is attached when you create the bead.
          </p>
        )}
        <button
          type="button"
          onClick={() => uploadInputRef.current?.click()}
          className="px-3 py-1.5 text-xs font-body text-shell-fg hover:text-loupe-accent border border-shell-border rounded hover:border-loupe-accent transition-colors w-full uppercase tracking-wider"
          data-testid="upload-screenshot-btn"
        >
          + Upload Screenshot
        </button>
        <input
          ref={uploadInputRef}
          type="file"
          accept="image/*"
          onChange={handleFileUpload}
          className="hidden"
          data-testid="upload-screenshot-input"
        />
      </div>

      {submitError && (
        <div
          className="flex items-start gap-2 px-3 py-2 rounded border border-priority-critical/40 bg-priority-critical/10 text-priority-critical text-xs font-body"
          data-testid="submit-error"
        >
          <span className="shrink-0 mt-px">&#x26A0;</span>
          <span className="flex-1">{submitError}</span>
          <button
            onClick={() => setSubmitError(null)}
            className="shrink-0 text-priority-critical/60 hover:text-priority-critical transition-colors"
            aria-label="Dismiss error"
          >
            &#x2715;
          </button>
        </div>
      )}

      {/* Create/Cancel — 2-column grid to match the Detail panel (lo-sy1g) */}
      <div className="grid grid-cols-2 gap-2 mt-1">
        <button
          onClick={handleSubmit}
          disabled={isSubmitting}
          className="py-2 bg-loupe-accent text-loupe-bg text-sm font-body font-medium rounded hover:opacity-90 transition-opacity disabled:opacity-50 uppercase tracking-wider"
          data-testid="create-bead"
        >
          {isSubmitting ? 'Creating...' : 'Create Bead'}
        </button>
        <button
          type="button"
          onClick={handleNewIssue}
          className="py-2 text-sm font-body text-loupe-muted border border-loupe-border rounded hover:text-loupe-text hover:border-loupe-accent transition-colors uppercase tracking-wider"
          data-testid="cancel-bead"
        >
          Cancel
        </button>
      </div>
      <p className="text-[10px] text-loupe-muted/50 text-center font-mono">Ctrl+Enter</p>
    </div>
  );
}
