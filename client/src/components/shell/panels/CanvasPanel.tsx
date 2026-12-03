import { useRef, type MutableRefObject, type RefObject } from 'react';
import type Konva from 'konva';
import { IconPlus, IconX } from '../../../icons/lucide';
import { Panel } from '../Panel';
import { ChromeBtn } from '../ChromeBtn';
import { CaptureCanvas } from '../../CaptureCanvas/CaptureCanvas';
import type { Annotation, CanvasActions, LiveAnnotations } from '../../CaptureCanvas/types';

interface CanvasSlot {
  id: string;
  imageDataUrl: string;
  annotations: Annotation[];
  thumbnail: string | null;
}

interface CanvasPanelProps {
  imageDataUrl: string | null;
  canvasSlots: CanvasSlot[];
  activeSlotIndex: number;
  /** Whether the canvas offers its own upload affordances. Off in bead view/edit
   *  mode so the detail-panel upload is the single attach path (lo-r9tm). */
  allowUpload?: boolean;
  hidden?: boolean;
  onStageRef: (stage: Konva.Stage | null) => void;
  onCanvasActions: (actions: CanvasActions) => void;
  onAnnotationsChange: (annotations: Annotation[]) => void;
  /** The active slot's live annotations (lo-ho8e); see CaptureCanvas. */
  liveAnnotationsRef?: MutableRefObject<LiveAnnotations | null>;
  onUpload: (dataUrl: string) => void;
  onSwitchSlot: (index: number) => void;
  onRemoveSlot: (index: number) => void;
  onAddScreenshot: () => void;
  stripFileInputRef: RefObject<HTMLInputElement>;
  onStripFileUpload: (e: React.ChangeEvent<HTMLInputElement>) => void;
  /** Canvas-only actions, shown in the title bar while an image is loaded (lo-ti8j:
   *  moved here from the app header, which they pushed onto a second row). */
  canvasActions: CanvasActions | null;
  isSaving: boolean;
  onSaveImages: () => void;
}

export function CanvasPanel({
  imageDataUrl,
  canvasSlots,
  activeSlotIndex,
  allowUpload = true,
  hidden,
  onStageRef,
  onCanvasActions,
  onAnnotationsChange,
  liveAnnotationsRef,
  onUpload,
  onSwitchSlot,
  onRemoveSlot,
  onAddScreenshot,
  stripFileInputRef,
  onStripFileUpload,
  canvasActions,
  isSaving,
  onSaveImages,
}: CanvasPanelProps) {
  const actions = imageDataUrl ? (
    <>
      <ChromeBtn onClick={onSaveImages} testId="save-images">
        {isSaving ? 'Saving...' : 'Save Images'}
      </ChromeBtn>
      {canvasActions && (
        <>
          <ChromeBtn
            variant="outline"
            onClick={canvasActions.undo}
            disabled={!canvasActions.canUndo}
            testId="undo"
            title="Undo (Ctrl+Z)"
          >
            Undo
          </ChromeBtn>
          <ChromeBtn
            variant="outline"
            onClick={canvasActions.redo}
            disabled={!canvasActions.canRedo}
            testId="redo"
            title="Redo (Ctrl+Shift+Z)"
          >
            Redo
          </ChromeBtn>
          <ChromeBtn
            variant="outline"
            onClick={canvasActions.clearAll}
            testId="clear-all"
            title="Clear all annotations"
          >
            Clear
          </ChromeBtn>
        </>
      )}
    </>
  ) : null;
  return (
    <Panel
      title="Canvas"
      testId="canvas-panel"
      hidden={hidden}
      className="canvas-panel"
      actions={actions}
    >
      <div className="canvas-stage-inset flex-1 min-h-0 relative bg-shell-void rounded-b-[10px] overflow-hidden">
        <span className="reg-mark reg-tl pointer-events-none" aria-hidden />
        <span className="reg-mark reg-tr pointer-events-none" aria-hidden />
        <span className="reg-mark reg-bl pointer-events-none" aria-hidden />
        <span className="reg-mark reg-br pointer-events-none" aria-hidden />
        {imageDataUrl ? (
          <CaptureCanvas
            imageDataUrl={imageDataUrl}
            onStageRef={onStageRef}
            onCanvasActions={onCanvasActions}
            initialAnnotations={
              activeSlotIndex >= 0 && activeSlotIndex < canvasSlots.length
                ? canvasSlots[activeSlotIndex].annotations
                : undefined
            }
            onAnnotationsChange={onAnnotationsChange}
            liveAnnotationsRef={liveAnnotationsRef}
          />
        ) : (
          <CanvasEmptyState onUpload={onUpload} allowUpload={allowUpload} />
        )}
        {canvasSlots.length > 0 && (
          <div
            className="absolute bottom-3 left-1/2 -translate-x-1/2 z-10 flex items-center gap-2 px-3 py-1.5 rounded-full border border-[var(--canvas-strip-border)] bg-[var(--canvas-strip-bg)] backdrop-blur-sm"
            data-testid="screenshot-strip"
          >
            {canvasSlots.map((slot, i) => (
              <div key={slot.id} className="relative shrink-0">
                <button
                  type="button"
                  onClick={() => onSwitchSlot(i)}
                  className={`w-8 h-8 rounded border-2 overflow-hidden transition-all ${
                    i === activeSlotIndex
                      ? 'border-shell-fg ring-1 ring-shell-border-soft'
                      : 'border-shell-border-soft hover:border-shell-fg'
                  }`}
                  title={`Screenshot ${i + 1}`}
                  data-testid={`screenshot-thumb-${i}`}
                >
                  {slot.thumbnail ? (
                    <img
                      src={slot.thumbnail}
                      alt={`Screenshot ${i + 1}`}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full bg-shell-wash flex items-center justify-center text-shell-muted text-[8px]">
                      {i + 1}
                    </div>
                  )}
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onRemoveSlot(i);
                  }}
                  className="absolute -top-1.5 -right-1.5 z-20 w-4 h-4 flex items-center justify-center rounded-full border border-shell-border-soft bg-shell-bg text-shell-muted hover:text-priority-critical hover:border-priority-critical/60 transition-colors shadow-sm"
                  title={`Remove screenshot ${i + 1}`}
                  aria-label={`Remove screenshot ${i + 1}`}
                  data-testid={`screenshot-remove-${i}`}
                >
                  <IconX size={10} strokeWidth={2.5} />
                </button>
              </div>
            ))}
            {allowUpload && (
              <>
                <div className="w-px h-6 bg-shell-border-soft opacity-50 shrink-0" aria-hidden />
                <button
                  type="button"
                  onClick={onAddScreenshot}
                  className="w-8 h-8 flex items-center justify-center rounded border border-shell-border-soft text-shell-muted hover:text-shell-fg hover:border-shell-fg transition-colors shrink-0"
                  title="Upload another screenshot"
                  aria-label="Upload another screenshot"
                  data-testid="screenshot-add"
                >
                  <IconPlus size={16} strokeWidth={2} />
                </button>
                <input
                  ref={stripFileInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={onStripFileUpload}
                  data-testid="screenshot-add-input"
                />
              </>
            )}
          </div>
        )}
      </div>
    </Panel>
  );
}

function CanvasEmptyState({
  onUpload,
  allowUpload,
}: {
  onUpload: (dataUrl: string) => void;
  allowUpload: boolean;
}) {
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') onUpload(reader.result);
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  return (
    <div
      className="h-full flex flex-col items-center justify-center gap-3"
      data-testid="empty-state"
    >
      <div className="shot-box w-[min(480px,85%)] aspect-[16/10] border border-shell-border-soft bg-shell-wash rounded-lg flex flex-col items-center justify-center gap-2 hover:border-shell-fg transition-colors">
        <p className="text-shell-faint font-mono text-[10px] tracking-wide uppercase">
          Screenshot preview
        </p>
        <p className="text-shell-fg font-mono text-sm">
          {allowUpload ? 'Cmd+V or Ctrl+V to paste' : 'Click a screenshot to view it here'}
        </p>
      </div>
      {allowUpload && (
        <>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center h-8 px-4 rounded-lg border border-shell-border-soft text-[10px] font-semibold uppercase tracking-[0.14em] text-shell-muted hover:border-shell-fg hover:text-shell-fg transition-colors"
            data-testid="upload-screenshot-canvas"
          >
            Upload Screenshot
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={handleFile}
          />
        </>
      )}
    </div>
  );
}
