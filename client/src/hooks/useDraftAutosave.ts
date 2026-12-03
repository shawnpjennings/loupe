import { useState, useEffect, useCallback, useRef } from 'react';

const AUTOSAVE_INTERVAL_MS = 30_000;
const STORAGE_PREFIX = 'loupe-draft-';

export interface DraftFormState {
  title: string;
  priority: number;
  issueType: string;
  description: string;
  ac: string;
  labels: string[];
  relatedBeads: string[];
  annotationJson: string | null;
  savedAt: string;
}

export interface UseDraftAutosaveParams {
  title: string;
  priority: number;
  issueType: string;
  description: string;
  ac: string;
  labels: string[];
  relatedBeads: string[];
  stageRef: React.RefObject<unknown>;
  workspaceRoot: string;
}

export interface UseDraftAutosaveReturn {
  draft: DraftFormState | null;
  restoreDraft: () => DraftFormState | null;
  dismissDraft: () => void;
  clearDraft: () => void;
}

function getStorageKey(workspaceRoot: string): string {
  return `${STORAGE_PREFIX}${workspaceRoot}`;
}

function parseDraft(raw: string | null): DraftFormState | null {
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null) return null;
    const obj = parsed as Record<string, unknown>;
    // Basic shape validation
    if (typeof obj.title !== 'string' || typeof obj.savedAt !== 'string') return null;
    return parsed as DraftFormState;
  } catch {
    return null;
  }
}

/**
 * A draft is only worth restoring if it has real user content. The AC field is
 * non-empty by default (CODE/BROWSER PASS on by default), so it must NOT count
 * as content — otherwise a pristine form autosaves and nags on every load (lo-50vi).
 */
function hasMeaningfulContent(d: DraftFormState): boolean {
  return d.title.trim().length > 0 || (d.description ?? '').trim().length > 0;
}

function loadDraft(workspaceRoot: string): DraftFormState | null {
  if (!workspaceRoot) return null;
  try {
    // Try exact key first
    const exact = parseDraft(localStorage.getItem(getStorageKey(workspaceRoot)));
    if (exact && hasMeaningfulContent(exact)) return exact;

    // Fallback: scan for any loupe-draft-* key (handles cwd mismatch, e.g. "." vs absolute path)
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key && key.startsWith(STORAGE_PREFIX) && key !== getStorageKey(workspaceRoot)) {
        const fallback = parseDraft(localStorage.getItem(key));
        if (fallback && hasMeaningfulContent(fallback)) return fallback;
      }
    }

    return null;
  } catch {
    return null;
  }
}

function saveDraft(workspaceRoot: string, draft: DraftFormState): void {
  if (!workspaceRoot) return;
  try {
    localStorage.setItem(getStorageKey(workspaceRoot), JSON.stringify(draft));
  } catch {
    // localStorage might be full or unavailable; silently ignore
  }
}

function removeDraft(workspaceRoot: string): void {
  if (!workspaceRoot) return;
  try {
    localStorage.removeItem(getStorageKey(workspaceRoot));
    // Also remove any fallback draft keys (handles cwd mismatch, e.g. "." vs absolute path)
    const keysToRemove: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key && key.startsWith(STORAGE_PREFIX) && key !== getStorageKey(workspaceRoot)) {
        keysToRemove.push(key);
      }
    }
    for (const key of keysToRemove) {
      localStorage.removeItem(key);
    }
  } catch {
    // Silently ignore
  }
}

/**
 * Extracts annotation JSON from a Konva stage ref.
 * The stageRef is typed as RefObject<unknown> to avoid coupling to Konva types.
 * At runtime it will be a Konva.Stage with a .toJSON() method.
 */
function extractAnnotationJson(stageRef: React.RefObject<unknown>): string | null {
  try {
    const stage = stageRef.current;
    if (!stage || typeof stage !== 'object') return null;
    const stageObj = stage as { toJSON?: () => string };
    if (typeof stageObj.toJSON === 'function') {
      return stageObj.toJSON();
    }
    return null;
  } catch {
    return null;
  }
}

export function useDraftAutosave(params: UseDraftAutosaveParams): UseDraftAutosaveReturn {
  const { workspaceRoot } = params;

  const [draft, setDraft] = useState<DraftFormState | null>(() => loadDraft(workspaceRoot));
  const [dismissed, setDismissed] = useState(false);
  const paramsRef = useRef(params);
  paramsRef.current = params;

  // Reload draft when workspace changes
  useEffect(() => {
    const loaded = loadDraft(workspaceRoot);
    setDraft(loaded);
    setDismissed(false);
  }, [workspaceRoot]);

  // Autosave interval
  useEffect(() => {
    if (!workspaceRoot) return;

    const interval = setInterval(() => {
      const current = paramsRef.current;
      // Only save if there is real user content. The AC field defaults to the
      // CODE/BROWSER PASS boilerplate, so it must NOT count — otherwise a pristine
      // form autosaves and the restore banner nags on every load (lo-50vi).
      const hasContent = current.title.trim().length > 0 || current.description.trim().length > 0;

      if (!hasContent) return;

      const draftData: DraftFormState = {
        title: current.title,
        priority: current.priority,
        issueType: current.issueType,
        description: current.description,
        ac: current.ac,
        labels: [...current.labels],
        relatedBeads: [...current.relatedBeads],
        annotationJson: extractAnnotationJson(current.stageRef),
        savedAt: new Date().toISOString(),
      };

      saveDraft(current.workspaceRoot, draftData);
    }, AUTOSAVE_INTERVAL_MS);

    return () => clearInterval(interval);
  }, [workspaceRoot]);

  const restoreDraft = useCallback((): DraftFormState | null => {
    const loaded = loadDraft(workspaceRoot);
    setDraft(null);
    setDismissed(true);
    return loaded;
  }, [workspaceRoot]);

  const dismissDraft = useCallback(() => {
    setDraft(null);
    setDismissed(true);
    removeDraft(workspaceRoot);
  }, [workspaceRoot]);

  const clearDraft = useCallback(() => {
    setDraft(null);
    setDismissed(true);
    removeDraft(workspaceRoot);
  }, [workspaceRoot]);

  return {
    draft: dismissed ? null : draft,
    restoreDraft,
    dismissDraft,
    clearDraft,
  };
}
