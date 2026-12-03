import type { RefObject } from 'react';
import type Konva from 'konva';
import { Panel } from '../Panel';
import { IssueForm } from '../../IssueForm';
import { BeadEditor } from '../../BeadEditor';
import type { CreatedBead } from '../../IssueForm';
import type { RecentIssue } from '../../../lib/api';

interface BeadDetailPanelProps {
  viewingBeadId: string | null;
  viewingBeadPreview: RecentIssue | null;
  /** When set (and no bead is being viewed), the new-bead form pre-links to this epic. */
  pendingParentId?: string | null;
  formResetKey: number;
  savedImages: { path: string; markdownLink: string }[];
  workspaceRoot: string;
  hasUnsavedCanvasImage: boolean;
  stageRef: RefObject<Konva.Stage | null>;
  hidden?: boolean;
  onBeadCreated: (bead: CreatedBead) => void;
  onBeadCreateError: (message: string) => void;
  onNewIssue: () => void;
  onNewRelatedBead: () => void;
  onSaveImages: () => Promise<{ path: string; markdownLink: string }[]>;
  onRemoveImage: (index: number) => void;
  onDirtyChange: (dirty: boolean) => void;
  onEditBead: (beadId: string) => void;
  onCloseBead: () => void;
  /** Fired after a successful bead Update — lets the shell clear the canvas (lo-r9tm). */
  onUpdated: () => void;
  /** An optimistic delete failed after the editor closed (lo-6fx0). */
  onDeleteFailed?: (beadId: string, message: string) => void;
}

export function BeadDetailPanel({
  viewingBeadId,
  viewingBeadPreview,
  pendingParentId,
  formResetKey,
  savedImages,
  workspaceRoot,
  hasUnsavedCanvasImage,
  stageRef,
  hidden,
  onBeadCreated,
  onBeadCreateError,
  onNewIssue,
  onNewRelatedBead,
  onSaveImages,
  onRemoveImage,
  onDirtyChange,
  onEditBead,
  onCloseBead,
  onUpdated,
  onDeleteFailed,
}: BeadDetailPanelProps) {
  return (
    <Panel title="Detail" testId="right-sidebar" hidden={hidden} className="bead-detail-panel">
      <div className="flex-1 min-h-0 overflow-y-auto scrollbar-hidden flex flex-col">
        {viewingBeadId ? (
          <BeadEditor
            // Fresh form per bead (lo-6mlu): no field of the previous bead survives
            // into the next one's load window.
            key={viewingBeadId}
            beadId={viewingBeadId}
            preview={
              viewingBeadPreview && viewingBeadPreview.id === viewingBeadId
                ? {
                    title: viewingBeadPreview.title,
                    status: viewingBeadPreview.status,
                    type: viewingBeadPreview.type,
                    priority: Number.isFinite(Number(viewingBeadPreview.priority))
                      ? Number(viewingBeadPreview.priority)
                      : undefined,
                  }
                : undefined
            }
            onClose={onCloseBead}
            onUpdated={onUpdated}
            onDeleteFailed={onDeleteFailed}
          />
        ) : (
          <IssueForm
            key={formResetKey}
            parentId={pendingParentId ?? undefined}
            savedImages={savedImages}
            onBeadCreated={onBeadCreated}
            onBeadCreateError={onBeadCreateError}
            onNewIssue={onNewIssue}
            onNewRelatedBead={onNewRelatedBead}
            stageRef={stageRef}
            workspaceRoot={workspaceRoot}
            hasUnsavedCanvasImage={hasUnsavedCanvasImage}
            onSaveImages={onSaveImages}
            onRemoveImage={onRemoveImage}
            onDirtyChange={onDirtyChange}
            onEditBead={onEditBead}
          />
        )}
      </div>
    </Panel>
  );
}
