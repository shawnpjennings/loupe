import type { AnnotationTool } from './types';
import { ANNOTATION_COLORS, TEXT_SIZE_MIN, TEXT_SIZE_MAX } from './types';
import {
  IconArrowRight,
  IconCircleDot,
  IconEraser,
  IconMousePointer,
  IconPencil,
  IconSquare,
  IconSquareDot,
  IconType,
  IconX,
  type LucideIconComponent,
} from '../../icons/lucide';

interface ToolbarProps {
  activeTool: AnnotationTool;
  activeColor: string;
  strokeWidth: number;
  fontSize: number;
  onToolChange: (tool: AnnotationTool) => void;
  onColorChange: (color: string) => void;
  onStrokeWidthChange: (width: number) => void;
  onFontSizeChange: (size: number) => void;
  onClear?: () => void;
}

interface ToolButton {
  tool: AnnotationTool;
  label: string;
  shortcut: string;
  Icon: LucideIconComponent;
}

const ICON_SIZE = 20;
const ICON_STROKE = 2;

const TOOLS: ToolButton[] = [
  { tool: 'select', label: 'Select', shortcut: 'V', Icon: IconMousePointer },
  { tool: 'rect', label: 'Rectangle', shortcut: 'R', Icon: IconSquare },
  { tool: 'arrow', label: 'Arrow', shortcut: 'A', Icon: IconArrowRight },
  { tool: 'text', label: 'Text', shortcut: 'T', Icon: IconType },
  { tool: 'freehand', label: 'Freehand', shortcut: 'F', Icon: IconPencil },
  { tool: 'number', label: 'Number', shortcut: 'N', Icon: IconCircleDot },
  { tool: 'numbered-rect', label: 'Numbered region', shortcut: 'B', Icon: IconSquareDot },
  { tool: 'eraser', label: 'Eraser', shortcut: 'E', Icon: IconEraser },
];

export function Toolbar({
  activeTool,
  activeColor,
  strokeWidth,
  fontSize,
  onToolChange,
  onColorChange,
  onStrokeWidthChange,
  onFontSizeChange,
  onClear,
}: ToolbarProps) {
  const isText = activeTool === 'text';
  return (
    <div className="canvas-tool-dock" data-testid="toolbar">
      {/* Wraps on a narrow canvas panel instead of spilling past the dock's border (lo-574e). */}
      <div className="flex flex-row flex-wrap justify-center gap-0.5 min-w-0">
        {TOOLS.map(({ tool, label, shortcut, Icon }) => (
          <button
            key={tool}
            type="button"
            onClick={() => onToolChange(tool)}
            className={`w-[38px] h-[38px] flex items-center justify-center rounded-lg transition-colors border ${
              activeTool === tool
                ? 'bg-loupe-accent text-shell-inv border-shell-border-soft'
                : 'border-transparent text-[var(--canvas-dock-fg)] hover:text-[var(--canvas-dock-fg-hover)] hover:border-[var(--canvas-dock-border)] hover:bg-shell-wash'
            }`}
            title={`${label} (${shortcut})`}
            data-testid={`tool-${tool}`}
          >
            <Icon size={ICON_SIZE} strokeWidth={ICON_STROKE} />
          </button>
        ))}
      </div>

      <div className="w-px h-8 bg-shell-border-soft mx-1 shrink-0 opacity-50" />

      <div className="flex flex-row flex-wrap justify-center gap-1 items-center min-w-0">
        {ANNOTATION_COLORS.map((color) => (
          <button
            key={color}
            type="button"
            onClick={() => onColorChange(color)}
            className={`w-6 h-6 rounded-full border-2 transition-transform ${
              activeColor === color ? 'border-shell-fg scale-110' : 'border-shell-border-soft'
            }`}
            style={{ backgroundColor: color }}
            title={color}
            data-testid={`color-${color}`}
          />
        ))}
      </div>

      <div className="w-px h-8 bg-shell-border-soft mx-1 shrink-0 opacity-50" />

      {/* One size slider that adapts: font size for the text tool (stroke is
          meaningless for text), stroke width for everything else (lo-h7t9). */}
      {isText ? (
        <div className="flex flex-row items-center gap-2 px-1" data-testid="text-size-control">
          <span
            className="font-body text-shell-muted leading-none select-none"
            aria-hidden
            style={{ fontSize: 16 }}
          >
            A
          </span>
          <input
            type="range"
            min={TEXT_SIZE_MIN}
            max={TEXT_SIZE_MAX}
            step="1"
            value={fontSize}
            onChange={(e) => onFontSizeChange(Number(e.target.value))}
            className="stroke-slider"
            title={`Text size: ${fontSize}px`}
            aria-label="Text size"
            data-testid="text-size"
          />
          <span className="text-xs font-mono text-shell-fg tabular-nums min-w-[1.5rem] text-center">
            {fontSize}
          </span>
        </div>
      ) : (
        <div className="flex flex-row items-center gap-2 px-1">
          <input
            type="range"
            min="1"
            max="12"
            step="1"
            value={strokeWidth}
            onChange={(e) => onStrokeWidthChange(Number(e.target.value))}
            className="stroke-slider"
            title={`Stroke size: ${strokeWidth}px`}
            aria-label="Stroke size"
            data-testid="stroke-width"
          />
          <span className="text-xs font-mono text-shell-fg tabular-nums min-w-[1.25rem] text-center">
            {strokeWidth}
          </span>
        </div>
      )}

      {onClear && (
        <>
          <div className="w-px h-8 bg-shell-border-soft mx-1 shrink-0 opacity-50" />
          <button
            type="button"
            onClick={onClear}
            className="w-[38px] h-[38px] flex items-center justify-center rounded-lg text-[var(--canvas-dock-fg)] hover:text-priority-critical hover:border-[var(--canvas-dock-border)] hover:bg-shell-wash border border-transparent transition-colors"
            title="Clear all annotations"
            data-testid="toolbar-clear"
          >
            <IconX size={ICON_SIZE} strokeWidth={ICON_STROKE} />
          </button>
        </>
      )}
    </div>
  );
}
