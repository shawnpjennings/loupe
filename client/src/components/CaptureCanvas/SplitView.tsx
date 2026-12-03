import { useState } from 'react';
import { CaptureCanvas } from './CaptureCanvas';
import { useClipboardPaste } from '../../hooks/useClipboardPaste';
import type Konva from 'konva';

interface SplitViewProps {
  onStageRefs?: (stages: { actual: Konva.Stage | null; expected: Konva.Stage | null }) => void;
}

export function SplitView({ onStageRefs }: SplitViewProps) {
  const [activePane, setActivePane] = useState<'actual' | 'expected'>('actual');
  const [actualImage, setActualImage] = useState<string | null>(null);
  const [expectedImage, setExpectedImage] = useState<string | null>(null);
  const [actualStage, setActualStage] = useState<Konva.Stage | null>(null);
  const [expectedStage, setExpectedStage] = useState<Konva.Stage | null>(null);

  useClipboardPaste((dataUrl) => {
    if (activePane === 'actual') {
      setActualImage(dataUrl);
    } else {
      setExpectedImage(dataUrl);
    }
  });

  const handleActualStageRef = (stage: Konva.Stage | null) => {
    setActualStage(stage);
    onStageRefs?.({ actual: stage, expected: expectedStage });
  };

  const handleExpectedStageRef = (stage: Konva.Stage | null) => {
    setExpectedStage(stage);
    onStageRefs?.({ actual: actualStage, expected: stage });
  };

  return (
    <div className="flex h-full" data-testid="split-view">
      {/* Actual pane */}
      <div
        className={`flex-1 min-w-0 flex flex-col border-r border-loupe-border ${
          activePane === 'actual' ? 'ring-1 ring-loupe-accent ring-inset' : ''
        }`}
        onClick={() => setActivePane('actual')}
      >
        <div className="px-3 py-1.5 bg-loupe-surface border-b border-loupe-border flex items-center justify-between">
          <span className="text-xs font-body font-medium text-loupe-muted uppercase tracking-wider">
            Actual — what's broken
          </span>
          {activePane === 'actual' && (
            <span className="text-xs font-mono text-loupe-accent">Active</span>
          )}
        </div>
        <div className="flex-1 overflow-hidden">
          {actualImage ? (
            <CaptureCanvas imageDataUrl={actualImage} onStageRef={handleActualStageRef} />
          ) : (
            <PaneEmpty label="Paste actual screenshot here" />
          )}
        </div>
      </div>

      {/* Expected pane */}
      <div
        className={`flex-1 min-w-0 flex flex-col ${
          activePane === 'expected' ? 'ring-1 ring-loupe-accent ring-inset' : ''
        }`}
        onClick={() => setActivePane('expected')}
      >
        <div className="px-3 py-1.5 bg-loupe-surface border-b border-loupe-border flex items-center justify-between">
          <span className="text-xs font-body font-medium text-loupe-muted uppercase tracking-wider">
            Expected — what it should look like
          </span>
          {activePane === 'expected' && (
            <span className="text-xs font-mono text-loupe-accent">Active</span>
          )}
        </div>
        <div className="flex-1 overflow-hidden">
          {expectedImage ? (
            <CaptureCanvas imageDataUrl={expectedImage} onStageRef={handleExpectedStageRef} />
          ) : (
            <PaneEmpty label="Paste expected screenshot here" />
          )}
        </div>
      </div>
    </div>
  );
}

function PaneEmpty({ label }: { label: string }) {
  return (
    <div className="h-full flex items-center justify-center bg-loupe-bg">
      <div className="border-2 border-dashed border-loupe-slate rounded-lg p-8 hover:border-loupe-accent transition-colors">
        <p className="text-loupe-muted font-mono text-xs">{label}</p>
      </div>
    </div>
  );
}
