import { useState, useEffect, useCallback, useRef } from 'react';
import { createPortal } from 'react-dom';
import {
  getBead,
  updateBead,
  deleteIssue,
  createIssue,
  saveImage,
  listWorkspaces,
  moveBead,
} from '../lib/api';
import type { BeadDetail, WorkspaceEntry } from '../lib/api';
import { formInputClass, formInputMonoClass, formLabelClass } from '../lib/formStyles';
import { PrioritySelector } from './IssueForm/PrioritySelector';
import { LabelChips } from './IssueForm/LabelChips';
import { BeadChips } from './IssueForm/BeadChips';
import { TypeIconGrid } from './IssueForm/TypeIconGrid';
import { DynamicTypeFields } from './IssueForm/DynamicTypeFields';
import {
  ISSUE_TYPES,
  emptyTypeFields,
  buildDescriptionFromTypeFields,
  parseDescriptionToTypeFields,
  appendImageMarkdown,
  migrateTypeFields,
  type IssueType,
} from './IssueForm/typeFields';
import { AcceptanceCriteriaBuilder } from './IssueForm/AcceptanceCriteriaBuilder';
import { parseAc, serializeAc, EMPTY_AC_STATE, type AcState } from '../lib/acBuilder';
import { copyToClipboard } from '../lib/copy-to-clipboard';
import { formatBeadStatus } from '../lib/beadStatus';
import { formatAgentContext } from '../lib/formatAgentContext';
import { BratPicker } from './BratPicker';
import { BeadNotes } from './BeadNotes';

const STATUS_OPTIONS = ['open', 'in_progress', 'blocked', 'closed', 'deferred'] as const;

const API_BASE = import.meta.env.VITE_API_BASE || '';

/**
 * Extract image references from a markdown blob.
 * Used to surface screenshots into the canvas chip strip while leaving the
 * description body untouched (the textarea shows the raw markdown).
 */
function extractImages(desc: string): { alt: string; src: string; filename: string }[] {
  const out: { alt: string; src: string; filename: string }[] = [];
  const re = /!\[([^\]]*)\]\(([^)]+)\)/g;
  let m;
  while ((m = re.exec(desc)) !== null) {
    const src = m[2];
    const filename = src.split('/').pop() || src;
    out.push({ alt: m[1], src, filename });
  }
  return out;
}

/**
 * Strip image references from a markdown blob — used when we need to
 * insert a fresh image set without duplicating existing references.
 */
function stripImages(desc: string): string {
  return desc.replace(/!\[[^\]]*\]\([^)]+\)\s*/g, '').trim();
}

/**
 * Thumbnail for a bead screenshot. Renders the image served from
 * /api/images/:filename, or a "not found" placeholder when the file is missing
 * (404) so a dead reference is visible instead of silently blank. (lo-8p66)
 */
function ScreenshotThumb({ filename }: { filename: string }) {
  const [errored, setErrored] = useState(false);

  if (errored) {
    return (
      <div
        className="w-16 h-16 flex flex-col items-center justify-center rounded border border-loupe-border bg-loupe-bg text-loupe-muted"
        data-testid="screenshot-thumb-missing"
        title={`${filename} — file not found`}
      >
        <span className="text-base leading-none">⚠</span>
        <span className="text-[8px] mt-0.5">not found</span>
      </div>
    );
  }

  return (
    <img
      src={`${API_BASE}/api/images/${encodeURIComponent(filename)}`}
      alt={filename}
      onError={() => setErrored(true)}
      className="w-16 h-16 object-cover rounded border border-loupe-border bg-loupe-bg"
      data-testid="screenshot-thumb-img"
    />
  );
}

interface BeadEditorPreview {
  title: string;
  status?: string;
  type?: string;
  priority?: number;
}

interface BeadEditorProps {
  beadId: string;
  onClose: () => void;
  /** Fired after a successful Update — lets the shell clear the shared canvas
   *  so it doesn't retain stale images post-save (lo-r9tm). */
  onUpdated?: () => void;
  /** Sidebar row data — seeds the form while full bead detail loads */
  preview?: BeadEditorPreview;
  /** Delete closes the editor optimistically (lo-6fx0); if the DELETE then
   *  fails, the editor is already gone, so the shell surfaces the error and
   *  reopens the bead. */
  onDeleteFailed?: (beadId: string, message: string) => void;
}

export function BeadEditor({
  beadId,
  onClose,
  onUpdated,
  preview,
  onDeleteFailed,
}: BeadEditorProps) {
  const [bead, setBead] = useState<BeadDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Form state
  const [title, setTitle] = useState('');
  const [priority, setPriority] = useState(2);
  const [status, setStatus] = useState('open');
  const [issueType, setIssueType] = useState<IssueType>('bug');
  const [typeFields, setTypeFields] = useState<Record<string, string>>(() =>
    emptyTypeFields('bug'),
  );
  const [labels, setLabels] = useState<string[]>([]);
  const [acState, setAcState] = useState<AcState>(EMPTY_AC_STATE);
  const [copiedId, setCopiedId] = useState(false);
  const [copiedAgentContext, setCopiedAgentContext] = useState(false);
  const [relatedBeads, setRelatedBeads] = useState<string[]>([]);
  // Structured child linking (lo-f4mx) — IDs queued here are re-parented to this
  // epic on save (replaces the old free-text 'Child beads' description textarea).
  const [childBeads, setChildBeads] = useState<string[]>([]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  /** Duplicate's own busy flag: Save and Duplicate used to share one (lo-806o). */
  const [isDuplicating, setIsDuplicating] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  // BRAT (epic child) workflow state (lo-xh97)
  const [showBratPicker, setShowBratPicker] = useState(false);
  const [confirmBratNav, setConfirmBratNav] = useState(false);

  // Image strip + active image (read out of description body for canvas display)
  const [images, setImages] = useState<{ alt: string; src: string; filename: string }[]>([]);
  const [activeImageIndex, setActiveImageIndex] = useState(0);

  // Move-to-workspace state
  const [workspaces, setWorkspaces] = useState<WorkspaceEntry[]>([]);
  const [moveTargetPath, setMoveTargetPath] = useState('');
  const [confirmMove, setConfirmMove] = useState(false);
  const [isMoving, setIsMoving] = useState(false);
  /** True once THIS bead's detail has loaded. Until then the form holds only
   *  the sidebar preview (or nothing), so every write path is off (lo-6mlu). */
  const ready = bead !== null && bead.id === beadId;
  /** Prevents a slow getBead response from overwriting in-flight user edits */
  const formTouchedRef = useRef(false);
  /** Unsaved-edit tracking (lo-6fx0): every edit bumps editSeqRef; a successful
   *  save records the seq it captured. They differ ⇔ there are unsaved edits. */
  const editSeqRef = useRef(0);
  const savedSeqRef = useRef(0);
  /** Drives the "Unsaved changes" marker (lo-806o); the refs stay the source of truth. */
  const [hasUnsaved, setHasUnsaved] = useState(false);
  const markEdited = () => {
    editSeqRef.current += 1;
    setHasUnsaved(true);
  };
  /** Lets background refetches drop results for a bead no longer shown, or
   *  results superseded by a newer save. (lo-6fx0) */
  const beadIdRef = useRef(beadId);
  beadIdRef.current = beadId;
  const saveGenRef = useRef(0);

  useEffect(() => {
    formTouchedRef.current = false;
    editSeqRef.current = 0;
    savedSeqRef.current = 0;
    setHasUnsaved(false);
  }, [beadId]);

  useEffect(() => {
    listWorkspaces()
      .then(({ workspaces: ws }) => setWorkspaces(ws.filter((w) => w.valid)))
      .catch(() => {
        // Non-fatal: control just won't render.
      });
  }, []);

  // Seed form from sidebar preview so testids render before getBead returns.
  // Once per beadId only: the parent passes a fresh preview object every render,
  // and re-seeding after load/save would revert fields to the stale sidebar row (lo-cs1c).
  const seededForRef = useRef<string | null>(null);
  /** Which fields the preview filled in (lo-beb0): until the bead loads, the
   *  others show no value instead of the P2 / BUG / OPEN useState defaults. */
  const [seeded, setSeeded] = useState({ priority: false, type: false, status: false });
  useEffect(() => {
    // Clearing the guard too lets the preview re-seed after StrictMode's
    // effect re-run (which runs this reset again).
    seededForRef.current = null;
    setSeeded({ priority: false, type: false, status: false });
  }, [beadId]);
  useEffect(() => {
    if (!preview || seededForRef.current === beadId) return;
    seededForRef.current = beadId;
    setTitle(preview.title);
    const next = { priority: false, type: false, status: false };
    if (preview.status) {
      setStatus(preview.status);
      next.status = true;
    }
    if (preview.type && (ISSUE_TYPES as readonly string[]).includes(preview.type)) {
      setIssueType(preview.type as IssueType);
      next.type = true;
    }
    if (preview.priority != null) {
      setPriority(preview.priority);
      next.priority = true;
    }
    setSeeded(next);
  }, [beadId, preview]);

  // Load bead data
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    setBead(null);

    getBead(beadId)
      .then((data) => {
        if (cancelled) return;
        seededForRef.current = beadId; // a late preview must not overwrite loaded data
        setBead(data);
        if (!formTouchedRef.current) {
          setTitle(data.title);
          setPriority(data.priority);
          setStatus(data.status);
          const loadedType = (ISSUE_TYPES as readonly string[]).includes(data.issue_type)
            ? (data.issue_type as IssueType)
            : 'bug';
          setIssueType(loadedType);
          setLabels(data.labels || []);
          const descNoImages = stripImages(data.description || '');
          setTypeFields(parseDescriptionToTypeFields(loadedType, descNoImages));
          setAcState(parseAc(data.acceptance_criteria));
          setImages(extractImages(data.description || ''));
          const related = (data.dependencies || [])
            .filter((d) => d.dependency_type === 'related')
            .map((d) => d.id);
          setRelatedBeads(related);
        }

        setLoading(false);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : 'Failed to load bead');
        setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [beadId]);

  // Inspector mode (4-panel shell) has no canvas of its own, so push a clicked
  // screenshot onto the App-owned CANVAS panel via the shared loupe:canvas-image
  // bridge (same one Flameshot ingest uses). Non-destructive: adds a slot.
  const openImageOnCanvas = useCallback(async (filename: string) => {
    try {
      const res = await fetch(`${API_BASE}/api/images/${encodeURIComponent(filename)}`);
      if (!res.ok) return;
      const blob = await res.blob();
      const dataUrl = await new Promise<string | null>((resolve) => {
        const reader = new FileReader();
        reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : null);
        reader.onerror = () => resolve(null);
        reader.readAsDataURL(blob);
      });
      if (dataUrl) {
        window.dispatchEvent(new CustomEvent('loupe:canvas-image', { detail: { dataUrl } }));
      }
    } catch {
      /* image fetch failed — nothing to open */
    }
  }, []);

  const buildFullDescription = useCallback(() => {
    const body = buildDescriptionFromTypeFields(issueType, typeFields);
    const imageLines = images.map((img) => `![${img.alt}](${img.src})`);
    return appendImageMarkdown(body, imageLines);
  }, [issueType, typeFields, images]);

  const handleTypeChange = useCallback(
    (t: IssueType) => {
      if (t === issueType) return;
      formTouchedRef.current = true;
      markEdited();
      setTypeFields(migrateTypeFields(issueType, t, typeFields));
      setIssueType(t);
    },
    [issueType, typeFields],
  );

  const handleTypeFieldChange = useCallback((key: string, value: string) => {
    formTouchedRef.current = true;
    markEdited();
    setTypeFields((prev) => ({ ...prev, [key]: value }));
  }, []);

  const handleCopyId = useCallback(async () => {
    if (await copyToClipboard(beadId)) {
      setCopiedId(true);
      setTimeout(() => setCopiedId(false), 1500);
    }
  }, [beadId]);

  const handleCopyAgentContext = useCallback(async () => {
    const activeWorkspace = workspaces.find((w) => w.active);
    const text = formatAgentContext({
      bead: {
        id: beadId,
        title: title.trim() || bead?.title || beadId,
        description: buildFullDescription(),
        status,
        priority,
        issue_type: issueType,
        labels,
        acceptance_criteria: serializeAc(acState) || bead?.acceptance_criteria,
      },
      workspacePath: activeWorkspace?.path,
    });
    if (await copyToClipboard(text)) {
      setCopiedAgentContext(true);
      setTimeout(() => setCopiedAgentContext(false), 2000);
    }
  }, [
    workspaces,
    beadId,
    title,
    bead,
    buildFullDescription,
    status,
    priority,
    issueType,
    labels,
    acState,
  ]);

  const handleSave = useCallback(async () => {
    if (!ready || !title.trim()) return;
    setIsSubmitting(true);
    setError(null);

    // Diff related deps against what was loaded so we only add NEW ones via PUT.
    // (PUT translates 'related' into bd dep add; resending an existing rel is a no-op
    // for bd but we filter anyway for cleanliness.)
    const existing = new Set(
      (bead?.dependencies || []).filter((d) => d.dependency_type === 'related').map((d) => d.id),
    );
    const newRelated = relatedBeads.filter((id) => !existing.has(id));
    // Chips the user removed: drop those links too (lo-belz).
    const removedRelated = [...existing].filter((id) => !relatedBeads.includes(id));

    const fields: Record<string, unknown> = {
      title,
      description: buildFullDescription(),
      priority,
      status,
      type: issueType,
      labels,
      acceptance_criteria: serializeAc(acState) || undefined,
    };
    if (newRelated.length > 0) {
      fields.related = newRelated;
    }
    if (removedRelated.length > 0) {
      fields.related_remove = removedRelated;
    }

    const seqAtSave = editSeqRef.current;
    const gen = ++saveGenRef.current;
    const relatedAtSave = relatedBeads;

    try {
      await updateBead(beadId, fields);
      // Link queued child beads (lo-f4mx) — same re-parent call BratPicker uses.
      if (childBeads.length > 0) {
        const failed: string[] = [];
        const reasons: string[] = [];
        for (const id of childBeads) {
          try {
            await updateBead(id, { parent: beadId });
          } catch (err) {
            failed.push(id);
            reasons.push(`${id}: ${err instanceof Error ? err.message : 'unknown error'}`);
          }
        }
        setChildBeads(failed);
        if (failed.length > 0) {
          // Say why — bd's own reason (lo-belz).
          setError(`Could not link child bead(s): ${reasons.join('; ')}`);
        }
      }
      // The write is durable here — respond now. The refetch below is
      // bookkeeping and must not hold the button on "Saving..." (lo-6fx0).
      savedSeqRef.current = seqAtSave;
      setHasUnsaved(editSeqRef.current !== seqAtSave);
      // The List shows the new values now, not after its next fetch (lo-806o).
      window.dispatchEvent(
        new CustomEvent('loupe:bead-saved', {
          detail: { id: beadId, fields: { title, priority, status, type: issueType } },
        }),
      );
      setToast(`Saved ${beadId}`);
      setTimeout(() => setToast(null), 3000);
      onUpdated?.(); // clear the shared canvas so it doesn't retain stale images (lo-r9tm)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Update failed');
      return;
    } finally {
      setIsSubmitting(false);
    }

    // Background re-sync (parent/children pills + the related-deps baseline the
    // next save diffs against). Dropped if the user moved to another bead or a
    // newer save started; never overwrites a related list edited since this save.
    void getBead(beadId)
      .then((updated) => {
        if (beadIdRef.current !== beadId || saveGenRef.current !== gen) return;
        setBead(updated);
        const serverRelated = (updated.dependencies || [])
          .filter((d) => d.dependency_type === 'related')
          .map((d) => d.id);
        setRelatedBeads((cur) => (cur === relatedAtSave ? serverRelated : cur));
      })
      .catch(() => {
        // Non-fatal: the save already landed; the next load re-syncs.
      });
  }, [
    ready,
    bead,
    beadId,
    title,
    buildFullDescription,
    priority,
    status,
    issueType,
    acState,
    labels,
    relatedBeads,
    childBeads,
    onUpdated,
  ]);

  // Queued-but-unsaved child links belong to the bead they were typed on.
  useEffect(() => {
    setChildBeads([]);
  }, [beadId]);

  // Refetch the bead (children/parent) without reseeding the edited form fields.
  // setBead only feeds the parent pill + Children section, not the form inputs
  // (those are reseeded only by the load effect, keyed on beadId). (lo-xh97)
  const refreshBead = useCallback(async () => {
    try {
      const updated = await getBead(beadId);
      setBead(updated);
    } catch {
      // Non-fatal: the Children list just won't refresh until next load.
    }
  }, [beadId]);

  // CREATE BRAT: open a new-bead form pre-linked to this epic. Guard unsaved
  // edits first (the single detail panel is about to swap to the new-bead form).
  const handleCreateBrat = useCallback(
    async (opts?: { force?: boolean; save?: boolean }) => {
      // Ask only when there are edits a save hasn't covered (lo-belz: it asked
      // after a save, and with nothing changed).
      if (editSeqRef.current !== savedSeqRef.current && !opts?.force) {
        setConfirmBratNav(true);
        return;
      }
      if (opts?.save) await handleSave();
      setConfirmBratNav(false);
      window.dispatchEvent(new CustomEvent('loupe:create-brat', { detail: { parentId: beadId } }));
    },
    [beadId, handleSave],
  );

  // Delete (lo-6fx0). With no unsaved edits, close immediately and let the
  // DELETE land in the background (it can take seconds behind other bd writes);
  // on failure the shell shows an error and reopens the bead — nothing is lost,
  // since the form matched the server. With unsaved edits, stay mounted showing
  // "Deleting..." so a failure leaves those edits in place.
  const handleDelete = useCallback(async () => {
    const hasUnsavedEdits = editSeqRef.current !== savedSeqRef.current;
    if (!hasUnsavedEdits && onDeleteFailed) {
      const id = beadId;
      onClose();
      try {
        await deleteIssue(id);
        window.dispatchEvent(new CustomEvent('loupe:issues-changed'));
      } catch (err) {
        onDeleteFailed(id, err instanceof Error ? err.message : 'Delete failed');
      }
      return;
    }
    setIsSubmitting(true);
    setError(null);
    try {
      await deleteIssue(beadId);
      window.dispatchEvent(new CustomEvent('loupe:issues-changed'));
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Delete failed');
    } finally {
      setIsSubmitting(false);
    }
  }, [beadId, onClose, onDeleteFailed]);

  const handleMove = useCallback(async () => {
    if (!moveTargetPath) return;
    setIsMoving(true);
    setError(null);
    try {
      const result = await moveBead(beadId, moveTargetPath);
      setToast(`Moved to ${result.target_rig} as ${result.new_id}`);
      setTimeout(() => onClose(), 1200);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Move failed');
    } finally {
      setIsMoving(false);
      setConfirmMove(false);
    }
  }, [beadId, moveTargetPath, onClose]);

  const handleDuplicate = useCallback(async () => {
    if (!ready || !title.trim()) return;
    setIsDuplicating(true);
    setError(null);

    try {
      const result = await createIssue({
        title: `Copy of ${title}`,
        description: stripImages(buildFullDescription()),
        type: issueType,
        priority,
        labels,
        acceptance_criteria: serializeAc(acState) || undefined,
      });
      setToast(`Duplicated as ${result.id}`);
      setTimeout(() => setToast(null), 4000);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Duplicate failed');
    } finally {
      setIsDuplicating(false);
    }
  }, [ready, title, buildFullDescription, issueType, acState, priority, labels]);

  // Screenshot upload/paste
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isUploading, setIsUploading] = useState(false);

  // Persist a new images array to the description body (replace the image block).
  const persistImagesToDescription = useCallback(
    async (newImages: { alt: string; src: string; filename: string }[]) => {
      const imageLines = newImages.map((img) => `![${img.alt}](${img.src})`);
      const newDesc = appendImageMarkdown(
        buildDescriptionFromTypeFields(issueType, typeFields),
        imageLines,
      );
      // A newer write (another persist or a Save) supersedes this one's refetch.
      const gen = ++saveGenRef.current;
      await updateBead(beadId, { description: newDesc });

      // The write is durable here — the caller responds now (lo-y71x). Re-sync
      // the strip from the server in the background, the same way handleSave
      // does (lo-6fx0): dropped if the user moved to another bead or a newer
      // write started, and never overwrites an image list changed since.
      void getBead(beadId)
        .then((updated) => {
          if (beadIdRef.current !== beadId || saveGenRef.current !== gen) return;
          const syncedImages = extractImages(updated.description || '');
          setImages((cur) => (cur === newImages ? syncedImages : cur));
          if (!formTouchedRef.current) {
            setBead(updated);
          }
        })
        .catch(() => {
          // Non-fatal: the write already landed; the next load re-syncs.
        });
    },
    [beadId, issueType, typeFields],
  );

  /** Screenshots pasted/picked before this bead's detail loaded (lo-6mlu). Persisting
   *  then would rebuild the description from an empty form, so they wait here and
   *  attach once the bead is ready. Per editor instance: a bead switch remounts. */
  const pendingShotsRef = useRef<{ dataUrl: string; originalName?: string }[]>([]);

  const addScreenshot = useCallback(
    async (dataUrl: string, originalName?: string) => {
      if (!ready) {
        pendingShotsRef.current.push({ dataUrl, originalName });
        setIsUploading(true);
        return;
      }
      formTouchedRef.current = true;
      markEdited();
      setIsUploading(true);
      try {
        let filename: string;
        if (originalName && originalName.trim()) {
          filename = originalName;
        } else {
          const timestamp = new Date().toISOString().slice(0, 19).replace(/[T:]/g, '-');
          filename = `bead-${timestamp}.png`;
        }
        const result = await saveImage(dataUrl, filename);
        const justFilename = result.path.split('/').pop() || result.path;
        const src = `docs/ticket_images/${justFilename}`;
        const newImages = [...images, { alt: justFilename, src, filename: justFilename }];
        setImages(newImages);
        setActiveImageIndex(newImages.length - 1);
        await persistImagesToDescription(newImages);
        setToast('Screenshot attached');
        setTimeout(() => setToast(null), 5000);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to save screenshot');
      } finally {
        setIsUploading(false);
      }
    },
    [ready, images, persistImagesToDescription],
  );

  // Attach queued screenshots once loaded, one per run: each attach updates
  // `images`, which gives a fresh addScreenshot and re-runs this for the next.
  useEffect(() => {
    if (!ready) return;
    const next = pendingShotsRef.current.shift();
    if (next) void addScreenshot(next.dataUrl, next.originalName);
  }, [ready, addScreenshot]);

  const removeScreenshot = useCallback(
    async (index: number) => {
      if (!ready) return;
      formTouchedRef.current = true;
      markEdited();
      const newImages = images.filter((_, i) => i !== index);
      setImages(newImages);
      setActiveImageIndex((cur) => {
        if (newImages.length === 0) return 0;
        if (cur >= newImages.length) return newImages.length - 1;
        if (cur > index) return cur - 1;
        return cur;
      });
      try {
        await persistImagesToDescription(newImages);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to remove screenshot');
      }
    },
    [ready, images, persistImagesToDescription],
  );

  const handleFileUpload = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string') addScreenshot(reader.result, file.name);
      };
      reader.readAsDataURL(file);
      e.target.value = '';
    },
    [addScreenshot],
  );

  // Paste handler for screenshots
  useEffect(() => {
    const handler = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of items) {
        if (item.type.startsWith('image/')) {
          e.preventDefault();
          const blob = item.getAsFile();
          if (!blob) return;
          const reader = new FileReader();
          reader.onload = () => {
            if (typeof reader.result === 'string') addScreenshot(reader.result);
          };
          reader.readAsDataURL(blob);
          return;
        }
      }
    };
    document.addEventListener('paste', handler);
    return () => document.removeEventListener('paste', handler);
  }, [addScreenshot]);

  // Ctrl+Enter to save
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
        e.preventDefault();
        handleSave();
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [handleSave]);

  // --- Early returns AFTER all hooks (Rules of Hooks) ---

  if (error && !bead && !loading) {
    return (
      <div
        className="flex-1 flex flex-col items-center justify-center gap-3"
        data-testid="bead-editor-error"
      >
        <p className="text-priority-critical font-body text-sm font-medium">{error}</p>
        <button
          type="button"
          onClick={onClose}
          className="text-xs text-loupe-muted hover:text-loupe-accent font-mono uppercase tracking-wider"
        >
          ← Back
        </button>
      </div>
    );
  }

  const formBody = (
    <div className="p-4 flex flex-col gap-3 h-full overflow-y-auto scrollbar-hidden">
      <div className="flex items-center justify-between">
        <button
          onClick={onClose}
          className="text-xs font-body text-loupe-muted hover:text-loupe-accent uppercase tracking-wider"
          data-testid="bead-editor-back"
        >
          ← Back
        </button>
        <button
          type="button"
          onClick={() => void handleCopyId()}
          className="font-mono text-sm text-loupe-accent hover:underline"
          data-testid="bead-editor-id"
          title={`Click to copy ${beadId}`}
        >
          {copiedId ? 'Copied!' : beadId}
        </button>
      </div>

      {bead?.parent && (
        <button
          type="button"
          onClick={() => {
            window.dispatchEvent(
              new CustomEvent('loupe:select-bead', { detail: { id: bead.parent!.id } }),
            );
          }}
          className="flex items-center gap-2 text-xs font-mono text-loupe-muted hover:text-loupe-accent"
          data-testid="bead-editor-parent-pill"
        >
          <span>↑</span>
          <span>{bead.parent.id}</span>
          <span className="font-body text-loupe-text/80 truncate">{bead.parent.title}</span>
        </button>
      )}

      {error && (
        <div
          data-testid="bead-editor-error-banner"
          className="px-2 py-1 text-[10px] font-body text-priority-critical bg-priority-critical/10 rounded flex items-center gap-1"
        >
          <span>{error}</span>
          <button
            onClick={() => setError(null)}
            className="text-priority-critical/60 hover:text-priority-critical ml-auto"
          >
            ✕
          </button>
        </div>
      )}

      {/* Editable fields stay read-only until this bead's detail has loaded
          (lo-6mlu): an edit made against the preview would block the load from
          filling description/AC/labels, and the next Save would blank them. */}
      <fieldset
        disabled={!ready}
        className="contents bead-editor-fields"
        aria-busy={!ready}
        data-testid="bead-editor-fields"
      >
        {/* Title */}
        <div>
          <label className={formLabelClass}>Title *</label>
          <input
            type="text"
            value={title}
            onChange={(e) => {
              formTouchedRef.current = true;
              markEdited();
              setTitle(e.target.value.slice(0, 120));
            }}
            onInput={() => {
              formTouchedRef.current = true;
              markEdited();
            }}
            placeholder={ready ? 'Brief description of the issue' : 'Loading…'}
            className={formInputClass}
            maxLength={120}
            data-testid="bead-editor-title"
          />
          <span className="text-[10px] text-loupe-muted/50 float-right">{title.length}/120</span>
        </div>

        {/* Priority & Status — directly under the title, above the type buttons (lo-pxcv) */}
        <div className="flex gap-3">
          <div className="flex-1">
            <label className={formLabelClass}>Priority</label>
            <PrioritySelector
              value={ready || seeded.priority ? priority : null}
              onChange={(p) => {
                formTouchedRef.current = true;
                markEdited();
                setPriority(p);
              }}
            />
          </div>
          <div className="flex-1">
            <label className={formLabelClass}>Status</label>
            <select
              value={ready || seeded.status ? status : ''}
              onChange={(e) => {
                formTouchedRef.current = true;
                markEdited();
                setStatus(e.target.value);
              }}
              className={formInputMonoClass}
              data-testid="bead-editor-status"
            >
              {!ready && !seeded.status && <option value="">…</option>}
              {STATUS_OPTIONS.map((s) => (
                <option key={s} value={s}>
                  {formatBeadStatus(s)}
                </option>
              ))}
            </select>
          </div>
        </div>
        {hasUnsaved && (
          <p
            className="-mt-1 text-[11px] font-body text-loupe-accent"
            role="status"
            data-testid="bead-editor-unsaved"
          >
            ● Unsaved changes — Save or Ctrl+Enter
          </p>
        )}

        <div>
          <TypeIconGrid
            value={ready || seeded.type ? issueType : null}
            onChange={handleTypeChange}
            testIdPrefix="bead-editor-type-"
          />
        </div>

        {(ready || seeded.type) && (
          <DynamicTypeFields
            issueType={issueType}
            fields={typeFields}
            onChange={handleTypeFieldChange}
          />
        )}

        {/* Add Child Beads — structured linking, replaces the old free-text
          'Child beads' textarea (lo-f4mx). IDs queued here re-parent on SAVE
          and then show up in the Children list below. */}
        {issueType === 'epic' && (
          <div>
            <label className={formLabelClass}>Add Child Beads</label>
            <BeadChips
              beadIds={childBeads}
              onChange={(next) => {
                formTouchedRef.current = true;
                markEdited();
                setChildBeads(next);
              }}
              inputTestId="child-beads"
              placeholder="e.g. lo-a1b2 — linked as children on save"
              chipTestIdPrefix="child-bead-chip"
              removeTestIdPrefix="remove-child-bead"
            />
          </div>
        )}

        {/* Acceptance Criteria (structured → acceptance_criteria, lo-9skm) */}
        <AcceptanceCriteriaBuilder
          value={acState}
          onChange={(next) => {
            formTouchedRef.current = true;
            markEdited();
            setAcState(next);
          }}
        />

        {/* Labels */}
        <div>
          <label className={formLabelClass}>Labels</label>
          <LabelChips
            labels={labels}
            onChange={(next) => {
              // Mark touched so a slow getBead response can't clobber this edit. (lo-dzib)
              formTouchedRef.current = true;
              markEdited();
              setLabels(next);
            }}
          />
        </div>

        {/* Related Beads */}
        <div>
          <label className={formLabelClass}>Related Beads</label>
          <BeadChips
            beadIds={relatedBeads}
            onChange={(next) => {
              // Mark touched so a slow getBead response can't clobber this edit. (lo-dzib)
              formTouchedRef.current = true;
              markEdited();
              setRelatedBeads(next);
            }}
          />
        </div>

        {/* Screenshots */}
        <div>
          <label className={formLabelClass}>Screenshots</label>
          {images.length > 0 && (
            <div className="flex flex-wrap gap-2 mb-2" data-testid="bead-editor-screenshots">
              {images.map((img, i) => (
                <div key={i} className="relative group w-16">
                  <button
                    type="button"
                    onClick={() => {
                      setActiveImageIndex(i);
                      void openImageOnCanvas(img.filename);
                    }}
                    className={`flex flex-col items-center gap-0.5 w-16 p-0.5 rounded border transition-colors ${
                      i === activeImageIndex
                        ? 'border-loupe-accent bg-loupe-accent/10'
                        : 'border-loupe-border hover:border-loupe-accent/50'
                    }`}
                    data-testid={`bead-editor-screenshot-${i}`}
                    title={`Show ${img.filename} on canvas`}
                  >
                    <ScreenshotThumb filename={img.filename} />
                    <span
                      className="max-w-full truncate text-[8px] font-mono text-loupe-accent"
                      title={img.filename}
                    >
                      {img.filename}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => removeScreenshot(i)}
                    className="absolute -top-1 -right-1 w-4 h-4 flex items-center justify-center rounded-full bg-loupe-bg border border-loupe-border text-[9px] text-loupe-muted hover:text-priority-critical opacity-0 group-hover:opacity-100 transition-opacity"
                    aria-label={`Remove ${img.filename}`}
                    data-testid={`bead-editor-screenshot-remove-${i}`}
                    title="Remove from bead"
                  >
                    ✕
                  </button>
                </div>
              ))}
            </div>
          )}
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={isUploading}
            className="px-3 py-1.5 text-xs font-body text-loupe-muted hover:text-loupe-accent border border-loupe-border rounded hover:border-loupe-accent transition-colors w-full disabled:opacity-50 uppercase tracking-wider"
            data-testid="bead-editor-upload-screenshot"
          >
            {isUploading ? 'Uploading...' : '+ Upload Screenshot'}
          </button>
        </div>
      </fieldset>

      {/* Notes — read-only (lo-ka66). Agents' evidence/decisions/close notes. */}
      <BeadNotes key={beadId} notes={bead?.notes} />

      {/* Move to workspace */}
      {workspaces.filter((w) => !w.active).length > 0 && (
        <div className="border-t border-loupe-border/50 pt-3">
          <div className={`${formLabelClass} mb-1`}>Move to workspace</div>
          {confirmMove ? (
            <div className="flex items-center gap-2" data-testid="bead-editor-move-confirm">
              <span className="flex-1 text-xs text-priority-critical font-body">
                Comments + history won't transfer.
              </span>
              <button
                onClick={() => setConfirmMove(false)}
                className="px-2 py-1 text-xs font-body text-loupe-muted hover:text-loupe-text rounded border border-loupe-border"
                data-testid="bead-editor-cancel-move"
              >
                Cancel
              </button>
              <button
                onClick={handleMove}
                disabled={isMoving}
                className="px-2 py-1 text-xs font-body text-white bg-loupe-accent hover:bg-loupe-accent/90 rounded disabled:opacity-50"
                data-testid="bead-editor-confirm-move"
              >
                {isMoving ? 'Moving...' : 'Confirm'}
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <select
                value={moveTargetPath}
                onChange={(e) => setMoveTargetPath(e.target.value)}
                className={formInputClass}
                data-testid="bead-editor-move-target"
              >
                <option value="">Choose workspace...</option>
                {workspaces
                  .filter((w) => !w.active)
                  .map((w) => (
                    <option key={w.path} value={w.path}>
                      {w.name}
                    </option>
                  ))}
              </select>
              <button
                onClick={() => setConfirmMove(true)}
                disabled={!moveTargetPath}
                className="px-3 py-1 text-xs font-body text-loupe-muted hover:text-loupe-accent rounded border border-loupe-border hover:border-loupe-accent disabled:opacity-50 disabled:hover:border-loupe-border disabled:hover:text-loupe-muted"
                data-testid="bead-editor-move-btn"
              >
                Move
              </button>
            </div>
          )}
        </div>
      )}

      {/* Save / Duplicate / Delete */}
      {loading && !bead && (
        <p className="text-[10px] font-body text-loupe-muted text-center">Loading {beadId}…</p>
      )}

      {/* Detail actions — 2-column grid (lo-bt7k) */}
      <div className="grid grid-cols-2 gap-2 mt-auto">
        <button
          onClick={() => {
            formTouchedRef.current = true;
            markEdited();
            void handleSave();
          }}
          disabled={!ready || isSubmitting || !title.trim()}
          className="py-2 bg-loupe-accent text-loupe-bg text-sm font-body font-medium rounded hover:opacity-90 transition-opacity disabled:opacity-50 uppercase tracking-wider"
          data-testid="bead-editor-save"
        >
          {isSubmitting ? 'Saving...' : 'Save'}
        </button>
        <button
          type="button"
          onClick={() => setConfirmDelete(true)}
          className="py-2 text-sm font-body text-loupe-muted border border-loupe-border rounded hover:text-priority-critical hover:border-priority-critical/50 transition-colors uppercase tracking-wider"
          data-testid="bead-editor-delete"
        >
          Delete
        </button>
        <button
          type="button"
          onClick={() => void handleCopyAgentContext()}
          className="py-2 text-sm font-body text-loupe-muted border border-loupe-border rounded hover:border-loupe-accent hover:text-loupe-accent transition-colors uppercase tracking-wider"
          data-testid="bead-editor-copy-agent-context"
          title="Copy formatted context for Claude Code or Cursor agents"
        >
          {copiedAgentContext ? 'Copied!' : 'Copy context'}
        </button>
        <button
          onClick={handleDuplicate}
          disabled={!ready || isSubmitting || isDuplicating || !title.trim()}
          className="py-2 text-sm font-body text-loupe-accent border border-loupe-accent rounded hover:bg-loupe-accent/10 transition-colors disabled:opacity-50 uppercase tracking-wider"
          data-testid="bead-editor-duplicate"
        >
          {isDuplicating ? 'Duplicating...' : 'Duplicate'}
        </button>
      </div>

      {confirmDelete && (
        <div className="flex items-center gap-2 w-full" data-testid="bead-editor-delete-confirm">
          <span className="text-xs text-priority-critical font-body">Delete this bead?</span>
          <div className="ml-auto flex gap-2">
            <button
              onClick={() => setConfirmDelete(false)}
              className="px-3 py-1 text-xs font-body text-loupe-muted hover:text-loupe-text rounded border border-loupe-border uppercase tracking-wider"
            >
              Cancel
            </button>
            <button
              onClick={handleDelete}
              disabled={isSubmitting}
              className="px-3 py-1 text-xs font-body text-white bg-priority-critical hover:bg-priority-critical rounded disabled:opacity-50 uppercase tracking-wider"
              data-testid="bead-editor-delete-confirm-btn"
            >
              {isSubmitting ? 'Deleting...' : 'Confirm'}
            </button>
          </div>
        </div>
      )}

      <p className="text-[10px] text-loupe-muted/50 text-center font-mono">Ctrl+Enter to save</p>

      {bead?.issue_type === 'epic' && (
        <div
          className="border-t border-loupe-border pt-3 flex flex-col gap-2"
          data-testid="brat-actions"
        >
          {confirmBratNav ? (
            <div className="flex flex-col gap-2" data-testid="brat-nav-confirm">
              <span className="text-xs text-loupe-text font-body">
                Unsaved changes to this epic. Save before creating a child?
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => void handleCreateBrat({ force: true, save: true })}
                  disabled={isSubmitting}
                  className="flex-1 py-1.5 text-xs font-body bg-loupe-accent text-loupe-bg rounded hover:opacity-90 disabled:opacity-50 uppercase tracking-wider"
                  data-testid="brat-nav-save"
                >
                  Save &amp; Continue
                </button>
                <button
                  type="button"
                  onClick={() => void handleCreateBrat({ force: true })}
                  className="flex-1 py-1.5 text-xs font-body text-loupe-muted border border-loupe-border rounded hover:text-loupe-text uppercase tracking-wider"
                  data-testid="brat-nav-discard"
                >
                  Discard
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmBratNav(false)}
                  className="flex-1 py-1.5 text-xs font-body text-loupe-muted border border-loupe-border rounded hover:text-loupe-text uppercase tracking-wider"
                  data-testid="brat-nav-cancel"
                >
                  Cancel
                </button>
              </div>
            </div>
          ) : (
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setShowBratPicker(true)}
                className="flex-1 py-2 text-sm font-body text-loupe-accent border border-loupe-accent rounded hover:bg-loupe-accent/10 transition-colors uppercase tracking-wider"
                data-testid="select-brats"
              >
                ✓ Select Children
              </button>
              <button
                type="button"
                onClick={() => void handleCreateBrat()}
                className="flex-1 py-2 text-sm font-body text-loupe-accent border border-loupe-accent rounded hover:bg-loupe-accent/10 transition-colors uppercase tracking-wider"
                data-testid="create-brat"
              >
                + New Child
              </button>
            </div>
          )}
        </div>
      )}

      {showBratPicker && bead && (
        <BratPicker
          epicId={beadId}
          existingChildIds={(bead.children ?? []).map((c) => c.id)}
          onClose={() => setShowBratPicker(false)}
          onAdded={() => void refreshBead()}
        />
      )}

      {bead?.children && bead.children.length > 0 && (
        <div className="border-t border-loupe-border pt-3" data-testid="bead-editor-children">
          <h3 className={`${formLabelClass} mb-2`}>Children ({bead.children.length})</h3>
          <ul className="space-y-1">
            {bead.children.map((child) => {
              const isClosed = child.status === 'closed';
              return (
                <li key={child.id}>
                  <button
                    type="button"
                    onClick={() =>
                      window.dispatchEvent(
                        new CustomEvent('loupe:select-bead', { detail: { id: child.id } }),
                      )
                    }
                    className={`w-full flex items-center gap-2 px-2 py-1 text-left rounded hover:bg-loupe-accent/10 ${isClosed ? 'opacity-50' : ''}`}
                    data-testid={`bead-editor-child-${child.id}`}
                  >
                    <span className="font-mono text-[10px] text-loupe-accent">{child.id}</span>
                    <span
                      className={`text-xs font-body truncate ${isClosed ? 'line-through text-loupe-muted' : 'text-loupe-text'}`}
                    >
                      {child.title}
                    </span>
                    <span className="text-[10px] font-mono ml-auto flex-shrink-0 text-loupe-muted">
                      {formatBeadStatus(child.status)}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );

  const toastPortal =
    toast &&
    createPortal(
      <div
        role="status"
        aria-live="polite"
        data-testid="bead-editor-toast"
        className="fixed bottom-4 right-4 z-[1100] px-4 py-2 text-sm font-body text-loupe-text bg-loupe-surface border border-loupe-accent rounded-lg shadow-lg"
      >
        {toast}
      </div>,
      document.body,
    );

  return (
    <>
      <div className="flex-1 min-h-0 flex flex-col" data-testid="bead-editor">
        {formBody}
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          onChange={handleFileUpload}
          className="hidden"
          data-testid="bead-editor-file-input"
        />
      </div>
      {toastPortal}
    </>
  );
}
