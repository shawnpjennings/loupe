import { useState, useCallback, useRef, useEffect } from 'react';
import { BrowserRouter, useNavigate, useLocation } from 'react-router-dom';
import type Konva from 'konva';
import type { Annotation, CanvasActions, LiveAnnotations } from './components/CaptureCanvas/types';
import { CommandPalette } from './components/CommandPalette';
import { ShortcutsOverlay } from './components/ShortcutsOverlay';
import { ToastContainer, useToast } from './components/shared/Toast';
import { useClipboardPaste } from './hooks/useClipboardPaste';
import { usePanelLayout } from './hooks/usePanelLayout';
import { useAppearance } from './hooks/useAppearance';
import { useBeadsSDK } from './hooks/useBeadsSDK';
import { saveImage, deleteImage, switchWorkspace, getWorkspace } from './lib/api';
import { shouldAutoSaveCanvas, annotationsSignature, mergeSavedImages } from './lib/canvasSave';
import { flattenSlot, flattenStage } from './components/CaptureCanvas/flattenSlot';
import { shouldResetOnWorkspaceChange } from './lib/workspaceChange';
import type { CreatedBead } from './components/IssueForm/IssueForm';
import type { RecentIssue } from './lib/api';
import { AppChrome } from './components/shell/AppChrome';
import { AppFooter } from './components/shell/AppFooter';
import { PanelShell } from './components/shell/PanelShell';
import { BeadListPanel } from './components/shell/panels/BeadListPanel';
import { BeadDetailPanel } from './components/shell/panels/BeadDetailPanel';
import { CanvasPanel } from './components/shell/panels/CanvasPanel';
import { TablePanel } from './components/shell/panels/TablePanel';
import { KanbanPanel } from './components/shell/panels/KanbanPanel';
import { MissionPanel } from './components/shell/panels/MissionPanel';
import { VIEW_PATHS, viewForPath, type ViewId } from './lib/viewModel';
import { ErrorBoundary, DevBoom } from './components/ErrorBoundary';

function App() {
  return (
    <BrowserRouter>
      <ErrorBoundary>
        <DevBoom />
        <AppShell />
      </ErrorBoundary>
    </BrowserRouter>
  );
}

interface CanvasSlot {
  id: string;
  imageDataUrl: string;
  annotations: Annotation[];
  thumbnail: string | null;
  /** This slot has been flattened to disk already — don't save it twice (lo-2nxe).
   *  Cleared again when its annotations change after the save (lo-8az5). */
  saved?: boolean;
  /** File this slot was last saved to; a re-save replaces it (lo-8az5). */
  savedPath?: string;
  /** annotationsSignature() at that save — `saved` holds only while it still matches. */
  savedSig?: string;
}

let slotCounter = 0;
function nextSlotId() {
  return `slot-${++slotCounter}`;
}

function AppShell() {
  const { theme, palette, setTheme, setPalette, toggleTheme } = useAppearance();
  const navigate = useNavigate();
  const location = useLocation();

  const [imageDataUrl, setImageDataUrl] = useState<string | null>(null);
  const [savedImages, setSavedImages] = useState<{ path: string; markdownLink: string }[]>([]);
  const [canvasSlots, setCanvasSlots] = useState<CanvasSlot[]>([]);
  // One live connection for the List panel AND the header's live dot, so the dot
  // stays truthful with the List panel hidden (lo-2yj6; shared since lo-75f7).
  const {
    issues: listIssues,
    isLive: listIsLive,
    loading: listLoading,
    error: listError,
  } = useBeadsSDK(50, true);
  const [activeSlotIndex, setActiveSlotIndex] = useState(-1);
  const [isSaving, setIsSaving] = useState(false);
  const [isCommandPaletteOpen, setIsCommandPaletteOpen] = useState(false);
  const [isShortcutsOpen, setIsShortcutsOpen] = useState(false);
  const stageRef = useRef<Konva.Stage | null>(null);
  const stripFileInputRef = useRef<HTMLInputElement>(null);
  const beadResetTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [canvasActions, setCanvasActions] = useState<CanvasActions | null>(null);
  /** The active slot's annotations as the canvas has them right now (lo-ho8e): the
   *  slot list catches up one render later, too late for a Ctrl+S right after a stroke. */
  const liveAnnotationsRef = useRef<LiveAnnotations | null>(null);
  const [workspaceRoot, setWorkspaceRoot] = useState('');
  const [workspaceName, setWorkspaceName] = useState('');
  const [viewingBeadId, setViewingBeadId] = useState<string | null>(null);
  const [viewingBeadPreview, setViewingBeadPreview] = useState<RecentIssue | null>(null);
  /** When set, the new-bead form pre-links the created bead to this epic (CREATE BRAT, lo-xh97). */
  const [pendingParentId, setPendingParentId] = useState<string | null>(null);
  const [isFormDirty, setIsFormDirty] = useState(false);
  const [showLeaveDialog, setShowLeaveDialog] = useState(false);
  const [formResetKey, setFormResetKey] = useState(0);
  const toast = useToast();

  const {
    layouts,
    visible: panelVisible,
    currentView,
    cols,
    rowHeight,
    gridBreakpoint,
    onDragStop,
    onResizeStop,
    applyView,
    togglePanelVisibility,
    openDetail,
    resetLayout,
  } = usePanelLayout();

  // lo-41lp: the URL picks the view (old URLs stay as aliases). A plain '/' load
  // keeps a saved temporary mix; any other view URL applies that view.
  const firstRouteRef = useRef(true);
  const initialViewRef = useRef(currentView);
  useEffect(() => {
    const routeView = viewForPath(location.pathname);
    const isFirst = firstRouteRef.current;
    firstRouteRef.current = false;
    if (!routeView) return;
    if (
      isFirst &&
      routeView === 'capture' &&
      initialViewRef.current !== null &&
      initialViewRef.current !== 'capture'
    ) {
      applyView('capture');
      return;
    }
    if (isFirst && routeView === 'capture') return;
    applyView(routeView);
  }, [location.pathname, applyView]);

  /** Pick a view from the header / palette / keys: URL + layout (re-picking the current view restores its set). */
  const selectView = useCallback(
    (view: ViewId) => {
      navigate(VIEW_PATHS[view]);
      applyView(view);
    },
    [navigate, applyView],
  );

  /** Focus toggles back to the view you came from. */
  const lastNonFocusViewRef = useRef<ViewId>('capture');
  if (currentView && currentView !== 'focus') lastNonFocusViewRef.current = currentView;
  const focusOn = currentView === 'focus';

  /** Reset the shared canvas (slots + active image + actions). The canvas is the
   *  create-flow surface; it must not carry stale images across bead navigation
   *  or edits (lo-r9tm). */
  const clearCanvas = useCallback(() => {
    setImageDataUrl(null);
    setCanvasSlots([]);
    setActiveSlotIndex(-1);
    setCanvasActions(null);
  }, []);

  const handleSelectBead = useCallback(
    (id: string, preview?: RecentIssue) => {
      setPendingParentId(null);
      setViewingBeadId(id);
      setViewingBeadPreview(preview ?? null);
      clearCanvas(); // don't drag the previous bead's / create-flow canvas along
      openDetail(); // Detail opens in place, in any view (lo-41lp)
    },
    [clearCanvas, openDetail],
  );

  const handleBeadCreated = useCallback(
    (bead: CreatedBead) => {
      toast.success({
        beadId: bead.id,
        title: bead.title,
        onClick: () => {
          setViewingBeadId(bead.id);
        },
        // Undo used to be a second, form-local toast that rendered inside the
        // transformed Detail panel over its buttons (lo-f9v8).
        ...(bead.undo && {
          action: { label: 'Undo', onClick: () => void bead.undo?.(), testId: 'undo-create' },
          testId: 'undo-toast',
        }),
      });
      // The created bead now links these files. Forget them as replaceable, so a
      // re-save in the 5s before the reset appends instead of deleting a file
      // the new bead points at (lo-8az5).
      setCanvasSlots((prev) => prev.map((s) => ({ ...s, savedPath: undefined })));
      if (beadResetTimerRef.current) clearTimeout(beadResetTimerRef.current);
      beadResetTimerRef.current = setTimeout(() => {
        setImageDataUrl(null);
        setSavedImages([]);
        setCanvasSlots([]);
        setActiveSlotIndex(-1);
        setCanvasActions(null);
        setFormResetKey((k) => k + 1);
        beadResetTimerRef.current = null;
      }, 5000);
    },
    [toast],
  );

  const handleBeadCreateError = useCallback(
    (message: string) => {
      toast.error(message);
    },
    [toast],
  );

  // The editor closes optimistically on delete (lo-6fx0). If the DELETE then
  // fails, say so and put the bead back in the Detail panel — unless the user
  // has already opened something else, in which case the toast links to it.
  const handleBeadDeleteFailed = useCallback(
    (id: string, message: string) => {
      toast.addToast({
        variant: 'error',
        beadId: id,
        title: 'Delete failed',
        message,
        onClick: () => setViewingBeadId(id),
        autoDismissMs: 8000,
        testId: 'bead-delete-error-toast',
      });
      setViewingBeadId((cur) => cur ?? id);
      window.dispatchEvent(new CustomEvent('loupe:issues-changed'));
    },
    [toast],
  );

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const workspaceParam = params.get('workspace');

    if (workspaceParam) {
      switchWorkspace(workspaceParam)
        .then((ws) => {
          setWorkspaceRoot(ws.root);
          setWorkspaceName(ws.name);
        })
        .catch(() => {
          getWorkspace()
            .then((ws) => {
              setWorkspaceRoot(ws.root);
              setWorkspaceName(ws.name);
            })
            .catch(() => {});
        });
    } else {
      getWorkspace()
        .then((ws) => {
          setWorkspaceRoot(ws.root);
          setWorkspaceName(ws.name);
        })
        .catch(() => {});
    }
  }, []);

  useEffect(() => {
    document.title = workspaceName ? `${workspaceName} \u2014 Loupe` : 'Loupe';
  }, [workspaceName]);

  useEffect(() => {
    const handler = (e: Event) => {
      const detail = (e as CustomEvent<{ id: string }>).detail;
      if (detail?.id) {
        setPendingParentId(null);
        setViewingBeadId(detail.id);
      }
    };
    window.addEventListener('loupe:select-bead', handler);
    return () => window.removeEventListener('loupe:select-bead', handler);
  }, []);

  // CREATE BRAT: swap the detail panel to a fresh new-bead form pre-linked to
  // the epic. (lo-xh97)
  useEffect(() => {
    const handler = (e: Event) => {
      const detail = (e as CustomEvent<{ parentId: string }>).detail;
      if (!detail?.parentId) return;
      setPendingParentId(detail.parentId);
      setViewingBeadId(null);
      setViewingBeadPreview(null);
      setFormResetKey((k) => k + 1);
      openDetail(); // the new-bead form is in Detail — open it in place (lo-41lp)
    };
    window.addEventListener('loupe:create-brat', handler);
    return () => window.removeEventListener('loupe:create-brat', handler);
  }, [openDetail]);

  const generateThumbnail = useCallback((dataUrl: string): Promise<string> => {
    return new Promise((resolve) => {
      const img = new window.Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const maxSize = 60;
        const ratio = Math.min(maxSize / img.width, maxSize / img.height);
        canvas.width = img.width * ratio;
        canvas.height = img.height * ratio;
        const ctx = canvas.getContext('2d');
        ctx?.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', 0.6));
      };
      img.onerror = () => resolve(dataUrl);
      img.src = dataUrl;
    });
  }, []);

  const addScreenshotSlot = useCallback(
    async (dataUrl: string) => {
      const slotId = nextSlotId();
      setImageDataUrl(dataUrl);
      setCanvasActions(null);
      setCanvasSlots((prev) => {
        setActiveSlotIndex(prev.length);
        return [...prev, { id: slotId, imageDataUrl: dataUrl, annotations: [], thumbnail: null }];
      });

      const thumbnail = await generateThumbnail(dataUrl);
      setCanvasSlots((prev) =>
        prev.map((slot) => (slot.id === slotId ? { ...slot, thumbnail } : slot)),
      );
    },
    [generateThumbnail],
  );

  const switchToSlot = useCallback(
    (index: number) => {
      if (index === activeSlotIndex) return;
      setCanvasSlots((prev) => {
        const slots = [...prev];
        if (index >= 0 && index < slots.length) {
          setActiveSlotIndex(index);
          setImageDataUrl(slots[index].imageDataUrl);
          setCanvasActions(null);
        }
        return slots;
      });
    },
    [activeSlotIndex],
  );

  const handleAnnotationsChange = useCallback(
    (newAnnotations: Annotation[]) => {
      setCanvasSlots((prev) => {
        if (activeSlotIndex < 0 || activeSlotIndex >= prev.length) return prev;
        const slots = [...prev];
        const slot = slots[activeSlotIndex];
        slots[activeSlotIndex] = {
          ...slot,
          annotations: newAnnotations,
          // Drawing after a save makes the slot unsaved again; undoing back to
          // the saved state makes it saved again (lo-8az5).
          ...(slot.savedSig !== undefined && {
            saved: annotationsSignature(newAnnotations) === slot.savedSig,
          }),
        };
        return slots;
      });
    },
    [activeSlotIndex],
  );

  const removeSlot = useCallback(
    (index: number) => {
      setCanvasSlots((prev) => {
        if (index < 0 || index >= prev.length) return prev;
        const slots = prev.filter((_, i) => i !== index);
        if (slots.length === 0) {
          setActiveSlotIndex(-1);
          setImageDataUrl(null);
          setCanvasActions(null);
        } else if (index === activeSlotIndex) {
          const newIndex = Math.min(index, slots.length - 1);
          setActiveSlotIndex(newIndex);
          setImageDataUrl(slots[newIndex].imageDataUrl);
          setCanvasActions(null);
        } else if (index < activeSlotIndex) {
          setActiveSlotIndex(activeSlotIndex - 1);
        }
        return slots;
      });
    },
    [activeSlotIndex],
  );

  const openStripFilePicker = useCallback(() => {
    stripFileInputRef.current?.click();
  }, []);

  const handleStripFileUpload = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string') {
          addScreenshotSlot(reader.result);
        }
      };
      reader.readAsDataURL(file);
      e.target.value = '';
    },
    [addScreenshotSlot],
  );

  const handlePaste = useCallback(
    (dataUrl: string) => {
      addScreenshotSlot(dataUrl);
    },
    [addScreenshotSlot],
  );

  useClipboardPaste(handlePaste);

  // Images pushed to POST /api/canvas/ingest (e.g. Flameshot) arrive over SSE
  // as a `loupe:canvas-image` window event — drop them onto the canvas exactly
  // like a paste/upload.
  useEffect(() => {
    const onCanvasImage = (e: Event) => {
      const detail = (e as CustomEvent<{ dataUrl?: unknown }>).detail;
      if (detail && typeof detail.dataUrl === 'string') {
        addScreenshotSlot(detail.dataUrl);
      }
    };
    window.addEventListener('loupe:canvas-image', onCanvasImage);
    return () => window.removeEventListener('loupe:canvas-image', onCanvasImage);
  }, [addScreenshotSlot]);

  const handleStageRef = useCallback((stage: Konva.Stage | null) => {
    stageRef.current = stage;
  }, []);

  const handleCanvasActions = useCallback((actions: CanvasActions) => {
    setCanvasActions(actions);
  }, []);

  const handleNewIssue = useCallback(() => {
    if (beadResetTimerRef.current) {
      clearTimeout(beadResetTimerRef.current);
      beadResetTimerRef.current = null;
    }
    setImageDataUrl(null);
    setSavedImages([]);
    setCanvasSlots([]);
    setActiveSlotIndex(-1);
    setCanvasActions(null);
  }, []);

  // "New related bead" keeps the FORM alive — cancel the pending post-creation
  // auto-reset so its delayed formResetKey bump can't remount the form and wipe
  // the pre-filled related bead link. (lo-9sws)
  //
  // But start with a FRESH canvas and carry NOTHING over (lo-odpp, decision B):
  // keeping the previous bead's image on the canvas re-attached it to the new
  // related bead and read as belonging to it. The original keeps its own image;
  // reach it via the Related Beads link. Clearing canvas state here does NOT
  // remount the form (we don't touch formResetKey), so the related link is safe.
  const handleNewRelatedBead = useCallback(() => {
    if (beadResetTimerRef.current) {
      clearTimeout(beadResetTimerRef.current);
      beadResetTimerRef.current = null;
    }
    setImageDataUrl(null);
    setSavedImages([]);
    setCanvasSlots([]);
    setActiveSlotIndex(-1);
    setCanvasActions(null);
  }, []);

  /** Last workspace the switcher reported — null until its first load (lo-2u1p). */
  const lastWorkspacePathRef = useRef<string | null>(null);

  const handleWorkspaceChange = useCallback((name: string, path: string) => {
    setWorkspaceName(name);
    const reset = shouldResetOnWorkspaceChange(lastWorkspacePathRef.current, path);
    lastWorkspacePathRef.current = path;
    // The first report after load is not a switch: don't wipe a bead the user
    // already opened or a screenshot they already pasted (lo-2u1p).
    if (!reset) return;
    setCanvasSlots([]);
    setActiveSlotIndex(-1);
    setImageDataUrl(null);
    setSavedImages([]);
    setCanvasActions(null);
    setViewingBeadId(null);
    setViewingBeadPreview(null);
    setPendingParentId(null);
  }, []);

  const handleReset = useCallback(() => {
    setImageDataUrl(null);
    setSavedImages([]);
    setCanvasActions(null);
    setViewingBeadId(null);
    setViewingBeadPreview(null);
    setPendingParentId(null);
    setCanvasSlots([]);
    setActiveSlotIndex(-1);
    setFormResetKey((k) => k + 1);
    selectView('capture');
  }, [selectView]);

  const hasUnsavedWork = isFormDirty || !!imageDataUrl || savedImages.length > 0;

  /** Does the canvas hold an image that has NOT been flattened to disk yet? (lo-2nxe)
   *  Any slot counts, not just the active one — inactive slots are saved on
   *  Create too (lo-eg78). */
  const hasUnsavedCanvasImage =
    shouldAutoSaveCanvas({
      hasCanvasImage: !!imageDataUrl,
      activeSlotId: canvasSlots[activeSlotIndex]?.id ?? null,
      savedSlotIds: canvasSlots.filter((s) => s.saved).map((s) => s.id),
    }) || canvasSlots.some((s) => !s.saved);

  const handleLogoClick = useCallback(() => {
    if (
      currentView === 'capture' &&
      !viewingBeadId &&
      !imageDataUrl &&
      !isFormDirty &&
      savedImages.length === 0
    ) {
      return;
    }
    if (hasUnsavedWork) {
      setShowLeaveDialog(true);
    } else {
      setViewingBeadId(null);
      selectView('capture');
    }
  }, [
    currentView,
    selectView,
    viewingBeadId,
    imageDataUrl,
    isFormDirty,
    savedImages.length,
    hasUnsavedWork,
    navigate,
  ]);

  const handleLeaveConfirm = useCallback(() => {
    setShowLeaveDialog(false);
    handleReset();
  }, [handleReset]);

  const handleLeaveCancel = useCallback(() => {
    setShowLeaveDialog(false);
  }, []);

  /**
   * Create-path save: flatten EVERY slot not yet on disk, in slot order (lo-eg78).
   * The active slot goes through the live stage exactly as Ctrl+S does; the
   * others aren't mounted, so they're rendered offscreen with their own
   * annotations. Already-saved slots are skipped (lo-2nxe). A slot annotated
   * after its save is re-flattened and REPLACES its earlier file: the chip swaps
   * in place and the superseded PNG is deleted (lo-8az5).
   *
   * Returns the full attached-image list after the pass, so Create attaches
   * exactly that list (the caller's savedImages prop may still hold the
   * superseded link).
   */
  const handleSaveUnsavedSlots = useCallback(async (): Promise<
    { path: string; markdownLink: string }[]
  > => {
    // The live stage exists only while the Canvas panel is mounted. Without it
    // every slot is flattened offscreen, so a screenshot uploaded from the
    // Detail form in a view with no canvas is still saved (lo-sacp).
    const stage = stageRef.current;
    const activeId = canvasSlots[activeSlotIndex]?.id ?? null;
    const saves: { previousPath?: string; result: { path: string; markdownLink: string } }[] = [];
    setIsSaving(true);
    try {
      for (const slot of canvasSlots) {
        // The active slot is judged by the canvas's live annotations: the list may not
        // have caught up with a stroke made just before Ctrl+S (lo-ho8e).
        const live = liveAnnotationsRef.current;
        const isLive =
          slot.id === activeId &&
          !!stage &&
          live !== null &&
          live.imageDataUrl === slot.imageDataUrl;
        const annotations = isLive ? live.annotations : slot.annotations;
        const upToDate =
          slot.saved &&
          (slot.savedSig === undefined || annotationsSignature(annotations) === slot.savedSig);
        if (upToDate) continue;
        try {
          const dataUrl =
            slot.id === activeId && stage
              ? flattenStage(stage)
              : await flattenSlot(slot.imageDataUrl, slot.annotations);
          const timestamp = new Date().toISOString().slice(0, 19).replace(/[T:]/g, '-');
          const result = await saveImage(dataUrl, `bead-${timestamp}.png`);
          saves.push({ previousPath: slot.savedPath, result });
          const savedSig = annotationsSignature(annotations);
          setCanvasSlots((prev) =>
            prev.map((s) =>
              s.id === slot.id
                ? { ...s, annotations, saved: true, savedPath: result.path, savedSig }
                : s,
            ),
          );
        } catch (err) {
          console.error('Failed to save canvas slot:', err);
        }
      }
      if (saves.length === 0) return savedImages;
      const { images, superseded } = mergeSavedImages(savedImages, saves);
      setSavedImages(images);
      for (const path of superseded) {
        const filename = path.split('/').pop();
        if (filename) {
          deleteImage(filename).catch((err) =>
            console.error('Failed to delete superseded image:', err),
          );
        }
      }
      return images;
    } finally {
      setIsSaving(false);
    }
  }, [canvasSlots, activeSlotIndex, savedImages]);

  const handleFocusToggle = useCallback(() => {
    selectView(currentView === 'focus' ? lastNonFocusViewRef.current : 'focus');
  }, [currentView, selectView]);

  const handleNewBead = useCallback(() => {
    setViewingBeadId(null);
    setPendingParentId(null);
    setFormResetKey((k) => k + 1);
    setImageDataUrl(null);
    setSavedImages([]);
    setCanvasSlots([]);
    setActiveSlotIndex(-1);
    setCanvasActions(null);
    selectView('capture');
  }, [selectView]);

  useKeyboardShortcut('Escape', () => {
    if (isCommandPaletteOpen) {
      setIsCommandPaletteOpen(false);
    } else if (isShortcutsOpen) {
      setIsShortcutsOpen(false);
    } else if (focusOn) {
      selectView(lastNonFocusViewRef.current);
    }
  });

  useKeyboardShortcut('F11', (e) => {
    e.preventDefault();
    handleFocusToggle();
  });

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key === '?') {
        setIsShortcutsOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, []);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 's') {
        e.preventDefault();
        void handleSaveUnsavedSlots();
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [handleSaveUnsavedSlots]);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault();
        setIsCommandPaletteOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, []);

  const viewHint = currentView ?? 'custom';

  return (
    <div className="h-screen flex flex-col bg-shell-bg text-shell-fg overflow-hidden">
      <AppChrome
        theme={theme}
        palette={palette}
        onThemeChange={setTheme}
        onPaletteChange={setPalette}
        currentView={currentView}
        panelVisible={panelVisible}
        onTogglePanel={togglePanelVisibility}
        onToggleTheme={toggleTheme}
        onLogoClick={handleLogoClick}
        onReset={handleReset}
        onNewBead={handleNewBead}
        onResetLayout={resetLayout}
        onSelectView={selectView}
        onWorkspaceChange={handleWorkspaceChange}
        isLive={listIsLive}
      />

      <div className="contents">
        <PanelShell
          layouts={layouts}
          cols={cols}
          rowHeight={rowHeight}
          gridBreakpoint={gridBreakpoint}
          visible={panelVisible}
          emptyState={
            <div
              className="flex flex-col items-center justify-center gap-3 py-24 text-center"
              data-testid="panels-empty-state"
            >
              <p className="text-sm text-shell-muted font-body">All panels are hidden.</p>
              <div className="flex gap-2">
                {(['beadList', 'beadDetail', 'canvas'] as const).map((id) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => togglePanelVisibility(id)}
                    className="px-3 py-1.5 text-xs font-body uppercase tracking-wider rounded border border-shell-border text-shell-fg hover:border-loupe-accent transition-colors"
                    data-testid={`empty-show-${id}`}
                  >
                    {id === 'beadList' ? 'List' : id === 'beadDetail' ? 'Detail' : 'Canvas'}
                  </button>
                ))}
              </div>
            </div>
          }
          onDragStop={onDragStop}
          onResizeStop={onResizeStop}
        >
          {{
            beadList: (
              <BeadListPanel
                issues={listIssues}
                loading={listLoading}
                error={listError}
                onSelectBead={handleSelectBead}
              />
            ),
            beadDetail: (
              <BeadDetailPanel
                viewingBeadId={viewingBeadId}
                viewingBeadPreview={viewingBeadPreview}
                pendingParentId={pendingParentId}
                formResetKey={formResetKey}
                savedImages={savedImages}
                workspaceRoot={workspaceRoot}
                hasUnsavedCanvasImage={hasUnsavedCanvasImage}
                stageRef={stageRef}
                onBeadCreated={handleBeadCreated}
                onBeadCreateError={handleBeadCreateError}
                onNewIssue={handleNewIssue}
                onNewRelatedBead={handleNewRelatedBead}
                onSaveImages={handleSaveUnsavedSlots}
                onRemoveImage={(index) =>
                  setSavedImages((prev) => prev.filter((_, i) => i !== index))
                }
                onDirtyChange={setIsFormDirty}
                onEditBead={handleSelectBead}
                onCloseBead={() => {
                  setViewingBeadId(null);
                  setViewingBeadPreview(null);
                  clearCanvas(); // Back to create mode with a fresh canvas
                }}
                onUpdated={clearCanvas} // after Update, don't leave stale images on the canvas
                onDeleteFailed={handleBeadDeleteFailed}
              />
            ),
            canvas: (
              <CanvasPanel
                imageDataUrl={imageDataUrl}
                canvasSlots={canvasSlots}
                activeSlotIndex={activeSlotIndex}
                allowUpload={!viewingBeadId}
                onStageRef={handleStageRef}
                onCanvasActions={handleCanvasActions}
                onAnnotationsChange={handleAnnotationsChange}
                liveAnnotationsRef={liveAnnotationsRef}
                onUpload={handlePaste}
                onSwitchSlot={switchToSlot}
                onRemoveSlot={removeSlot}
                onAddScreenshot={openStripFilePicker}
                stripFileInputRef={stripFileInputRef}
                onStripFileUpload={handleStripFileUpload}
                canvasActions={canvasActions}
                isSaving={isSaving}
                onSaveImages={() => {
                  void handleSaveUnsavedSlots();
                }}
              />
            ),
            table: <TablePanel workspaceName={workspaceName} onSelectBead={handleSelectBead} />,
            kanban: <KanbanPanel onSelectBead={handleSelectBead} />,
            mission: <MissionPanel onSelectBead={handleSelectBead} />,
          }}
        </PanelShell>
      </div>

      <AppFooter viewHint={`${viewHint} · ⌘K`} onOpenShortcuts={() => setIsShortcutsOpen(true)} />

      <CommandPalette
        isOpen={isCommandPaletteOpen}
        onClose={() => setIsCommandPaletteOpen(false)}
        actions={{
          onSelectView: selectView,
          onNewBead: handleNewBead,
          onSaveImages: () => {
            void handleSaveUnsavedSlots();
          },
          onShowShortcuts: () => setIsShortcutsOpen(true),
          onSelectBead: (id, preview) => handleSelectBead(id, preview),
          viewingBeadId,
        }}
      />
      <ShortcutsOverlay isOpen={isShortcutsOpen} onClose={() => setIsShortcutsOpen(false)} />

      <ToastContainer toasts={toast.toasts} onDismiss={toast.dismiss} />

      {showLeaveDialog && (
        <LeaveConfirmDialog onStay={handleLeaveCancel} onLeave={handleLeaveConfirm} />
      )}
    </div>
  );
}

function LeaveConfirmDialog({ onStay, onLeave }: { onStay: () => void; onLeave: () => void }) {
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onStay();
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [onStay]);

  return (
    <div
      className="fixed inset-0 z-[1000] flex items-center justify-center bg-black/60"
      onClick={onStay}
      data-testid="leave-confirm-overlay"
    >
      <div
        className="float-card p-6 max-w-md w-full mx-4"
        onClick={(e) => e.stopPropagation()}
        data-testid="leave-confirm-dialog"
      >
        <h2 className="text-lg font-semibold text-shell-fg mb-2">
          Are you sure you want to leave?
        </h2>
        <p className="text-sm text-shell-muted mb-6">You have unsaved changes that will be lost.</p>
        <div className="flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={onStay}
            className="px-4 py-2 text-sm text-shell-fg border border-shell-border-soft rounded-lg hover:bg-shell-wash transition-colors uppercase tracking-wider"
            data-testid="leave-confirm-stay"
          >
            Stay
          </button>
          <button
            type="button"
            onClick={onLeave}
            className="px-4 py-2 text-sm font-medium bg-shell-fg text-shell-inv rounded-lg hover:opacity-90 transition-opacity uppercase tracking-wider"
            data-testid="leave-confirm-leave"
          >
            Leave
          </button>
        </div>
      </div>
    </div>
  );
}

function useKeyboardShortcut(key: string, handler: (e: KeyboardEvent) => void) {
  const handlerRef = useRef(handler);
  handlerRef.current = handler;

  useEffect(() => {
    const listener = (e: KeyboardEvent) => {
      if (e.key === key) {
        handlerRef.current(e);
      }
    };
    window.addEventListener('keydown', listener);
    return () => window.removeEventListener('keydown', listener);
  }, [key]);
}

export default App;
