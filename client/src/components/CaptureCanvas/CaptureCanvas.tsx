import { useState, useRef, useCallback, useEffect, useLayoutEffect, useMemo } from 'react';
import type { MutableRefObject } from 'react';
import {
  Stage,
  Layer,
  Rect,
  Arrow,
  Line,
  Text,
  Image as KonvaImage,
  Group,
  Transformer,
  Circle,
} from 'react-konva';
import type Konva from 'konva';
import { Toolbar } from './Toolbar';
import type {
  Annotation,
  AnnotationTool,
  CanvasActions,
  LiveAnnotations,
  RectAnnotation,
  ArrowAnnotation,
  FreehandAnnotation,
  TextAnnotation,
  NumberAnnotation,
  NumberedRectAnnotation,
} from './types';
import {
  DEFAULT_COLOR,
  DEFAULT_TEXT_SIZE,
  TOOL_SHORTCUTS,
  badgeColorForNumber,
  nextBadgeNumber,
} from './types';
import { FONT_KONVA_UI } from '../../lib/fonts';

interface CaptureCanvasProps {
  imageDataUrl: string | null;
  onStageRef?: (stage: Konva.Stage | null) => void;
  onCanvasActions?: (actions: CanvasActions) => void;
  initialAnnotations?: Annotation[];
  onAnnotationsChange?: (annotations: Annotation[]) => void;
  /**
   * Set to the live annotations before the next input event (layout effect), so a
   * Ctrl+S pressed right after a stroke sees it even before the parent re-renders
   * from onAnnotationsChange (lo-ho8e).
   */
  liveAnnotationsRef?: MutableRefObject<LiveAnnotations | null>;
}

/**
 * Walk up the Konva node tree from a target node to find the nearest
 * ancestor (or self) that carries an `annotationId` attribute.
 * Stops at the Layer boundary to avoid false positives.
 */
function findAnnotationNode(target: Konva.Node): Konva.Node | null {
  let node: Konva.Node | null = target;
  while (node && !node.getAttr('annotationId')) {
    node = node.parent as Konva.Node | null;
    if (node && node.nodeType === 'Layer') {
      node = null;
      break;
    }
  }
  return node;
}

export function CaptureCanvas({
  imageDataUrl,
  onStageRef,
  onCanvasActions,
  initialAnnotations,
  onAnnotationsChange,
  liveAnnotationsRef,
}: CaptureCanvasProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<Konva.Stage>(null);
  const [stageSize, setStageSize] = useState({ width: 800, height: 600 });
  const [image, setImage] = useState<HTMLImageElement | null>(null);
  const [scale, setScale] = useState(1);

  // Annotation state
  const [annotations, setAnnotations] = useState<Annotation[]>([]);
  const [redoStack, setRedoStack] = useState<Annotation[][]>([]);
  const [activeTool, setActiveTool] = useState<AnnotationTool>('select');
  const [activeColor, setActiveColor] = useState<string>(DEFAULT_COLOR);
  const [strokeWidth, setStrokeWidth] = useState(3);
  const [fontSize, setFontSize] = useState(DEFAULT_TEXT_SIZE);
  const [currentAnnotation, setCurrentAnnotation] = useState<Annotation | null>(null);
  /**
   * The drag in progress — start point and latest shape — kept in a ref so the
   * handlers never read a stale render's value (lo-qwxg): a fast flick delivers
   * the last mousemove and the mouseup in the same task, before React re-renders.
   * `currentAnnotation` (state) only drives the on-screen preview.
   */
  const drawingRef = useRef<{ start: { x: number; y: number }; shape: Annotation | null } | null>(
    null,
  );
  const [editingTextId, setEditingTextId] = useState<string | null>(null);
  const [selectedAnnotationId, setSelectedAnnotationId] = useState<string | null>(null);
  const textInputRef = useRef<HTMLTextAreaElement>(null);
  const transformerRef = useRef<Konva.Transformer>(null);
  const editingReadyRef = useRef(false);
  const preEditSnapshotRef = useRef<Annotation[] | null>(null);
  /** The annotations array the last image load restored (see the emit effect). */
  const loadedAnnotationsRef = useRef<Annotation[] | null>(null);
  /** The image the current annotations state belongs to (lo-ho8e). */
  const annotationsOwnerRef = useRef<string | null>(null);

  // Load image when data URL changes — restore or reset annotations
  useEffect(() => {
    if (!imageDataUrl) {
      setImage(null);
      return;
    }
    const img = new window.Image();
    img.onload = () => {
      setImage(img);
    };
    img.src = imageDataUrl;

    // Restore saved annotations or clear for new image. The parent already
    // holds these for this slot, so this reset is not emitted back (lo-bpjg).
    const restored = initialAnnotations ?? [];
    loadedAnnotationsRef.current = restored;
    annotationsOwnerRef.current = imageDataUrl;
    setAnnotations(restored);
    setRedoStack([]);
    drawingRef.current = null;
    setCurrentAnnotation(null);
    setEditingTextId(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [imageDataUrl]);

  // Tagged with the image these annotations were loaded for (set together with the
  // reset in the load effect), so in the render between a slot switch and that reset
  // the old slot's annotations are never published as the new slot's.
  useLayoutEffect(() => {
    if (liveAnnotationsRef) {
      liveAnnotationsRef.current = { imageDataUrl: annotationsOwnerRef.current, annotations };
    }
  }, [annotations, liveAnnotationsRef]);

  // Emit annotation changes to parent — only real changes to THIS slot's
  // annotations (lo-bpjg). The effect used to re-run whenever the parent's
  // callback changed, and on a paste the callback changes (it now targets the
  // new slot) one render before the reset to the new slot's annotations, so the
  // OLD slot's annotations were written into the new one; a second quick paste
  // then left them there. The callback is read through a ref, and the reset
  // itself (already the parent's state) is not echoed back.
  const onAnnotationsChangeRef = useRef(onAnnotationsChange);
  onAnnotationsChangeRef.current = onAnnotationsChange;
  useEffect(() => {
    // Skip once: a later redo may hand back this same array, and that is a real change.
    if (annotations === loadedAnnotationsRef.current) {
      loadedAnnotationsRef.current = null;
      return;
    }
    onAnnotationsChangeRef.current?.(annotations);
  }, [annotations]);

  // Resize stage to fit container, letterboxed
  useEffect(() => {
    const updateSize = () => {
      if (!containerRef.current) return;
      const { clientWidth, clientHeight } = containerRef.current;
      // Parked while its panel is hidden (lo-41lp keep-alive) the container measures
      // 0×0 — keep the last real size so Create can still flatten the stage.
      if (clientWidth === 0 || clientHeight === 0) return;
      setStageSize({ width: clientWidth, height: clientHeight });

      if (image) {
        const scaleX = clientWidth / image.width;
        const scaleY = clientHeight / image.height;
        setScale(Math.min(scaleX, scaleY, 1));
      }
    };

    updateSize();
    const observer = new ResizeObserver(updateSize);
    if (containerRef.current) observer.observe(containerRef.current);
    return () => observer.disconnect();
  }, [image]);

  // Forward stage ref
  useEffect(() => {
    onStageRef?.(stageRef.current);
  }, [onStageRef]);

  // Image offset for letterboxing (memoized so callbacks can depend on it)
  const imageOffset = useMemo(
    () =>
      image
        ? {
            x: (stageSize.width - image.width * scale) / 2,
            y: (stageSize.height - image.height * scale) / 2,
          }
        : { x: 0, y: 0 },
    [image, stageSize.width, stageSize.height, scale],
  );

  // Get pointer position in image coordinates
  // Bug 1 fix: subtract imageOffset before dividing by scale
  // `clampToStage`: a release off the stage (lo-eq6h) lands on the nearest stage edge.
  const getPointerPos = useCallback(
    (clampToStage = false): { x: number; y: number } | null => {
      const stage = stageRef.current;
      if (!stage) return null;
      const raw = stage.getPointerPosition();
      if (!raw) return null;
      const pos = clampToStage
        ? {
            x: Math.min(Math.max(raw.x, 0), stage.width()),
            y: Math.min(Math.max(raw.y, 0), stage.height()),
          }
        : raw;
      // Subtract the layer offset, then convert to image coords
      return {
        x: (pos.x - imageOffset.x) / scale,
        y: (pos.y - imageOffset.y) / scale,
      };
    },
    [scale, imageOffset],
  );

  const pushAnnotation = useCallback((annotation: Annotation) => {
    setAnnotations((prev) => [...prev, annotation]);
    setRedoStack([]); // Clear redo stack on new action
  }, []);

  const undo = useCallback(() => {
    setAnnotations((prev) => {
      if (prev.length === 0) return prev;
      const next = prev.slice(0, -1);
      setRedoStack((redo) => [...redo, prev]);
      return next;
    });
  }, []);

  const redo = useCallback(() => {
    setRedoStack((prev) => {
      if (prev.length === 0) return prev;
      const last = prev[prev.length - 1];
      setAnnotations(last);
      return prev.slice(0, -1);
    });
  }, []);

  // Keyboard shortcuts (must be after undo/redo definitions)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (editingTextId) return;
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;

      const key = e.key.toLowerCase();
      const meta = e.metaKey || e.ctrlKey;

      if (meta && key === 'z' && e.shiftKey) {
        e.preventDefault();
        redo();
        return;
      }
      if (meta && key === 'z') {
        e.preventDefault();
        undo();
        return;
      }

      if (!meta && !e.altKey && TOOL_SHORTCUTS[key]) {
        setActiveTool(TOOL_SHORTCUTS[key]);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [editingTextId, undo, redo]);

  const clearAll = useCallback(() => {
    if (annotations.length === 0) return;
    if (!window.confirm('Clear all annotations?')) return;
    setRedoStack((prev) => [...prev, annotations]);
    setAnnotations([]);
  }, [annotations]);

  // Expose undo/redo/clear to parent (for header bar buttons)
  useEffect(() => {
    onCanvasActions?.({
      undo,
      redo,
      clearAll,
      canUndo: annotations.length > 0,
      canRedo: redoStack.length > 0,
    });
  }, [onCanvasActions, undo, redo, clearAll, annotations.length, redoStack.length]);

  const generateId = () => crypto.randomUUID();

  // Deselect when switching away from select tool
  useEffect(() => {
    if (activeTool !== 'select') {
      setSelectedAnnotationId(null);
    }
  }, [activeTool]);

  // Attach Transformer to selected node
  useEffect(() => {
    const tr = transformerRef.current;
    if (!tr) return;
    if (!selectedAnnotationId) {
      tr.nodes([]);
      tr.getLayer()?.batchDraw();
      return;
    }
    const stage = stageRef.current;
    if (!stage) return;
    const node = stage.findOne(`[annotationId=${selectedAnnotationId}]`);
    if (node) {
      tr.nodes([node]);
      tr.getLayer()?.batchDraw();
    }
  }, [selectedAnnotationId, annotations]);

  // Handle drag end — update annotation position in state
  const handleDragEnd = useCallback(
    (id: string, node: Konva.Node) => {
      const x = node.x();
      const y = node.y();
      // Save pre-drag state for undo
      setRedoStack((prev) => [...prev, annotations]);
      setAnnotations((prev) =>
        prev.map((a) => {
          if (a.id !== id) return a;
          switch (a.type) {
            case 'rect':
            case 'text':
            case 'number':
            case 'numbered-rect':
              return { ...a, x, y };
            case 'arrow':
              // Arrow was dragged as a whole — offset points by the drag delta
              return {
                ...a,
                points: [a.points[0] + x, a.points[1] + y, a.points[2] + x, a.points[3] + y] as [
                  number,
                  number,
                  number,
                  number,
                ],
              };
            case 'freehand': {
              // Offset all points by drag position
              const pts = [];
              for (let i = 0; i < a.points.length; i += 2) {
                pts.push(a.points[i] + x, a.points[i + 1] + y);
              }
              return { ...a, points: pts };
            }
          }
        }),
      );
      // Reset node position since we stored the offset in annotation data
      node.position({ x: 0, y: 0 });
    },
    [annotations],
  );

  // Handle transform end — update annotation dimensions
  const handleTransformEnd = useCallback(
    (id: string, node: Konva.Node) => {
      setRedoStack((prev) => [...prev, annotations]);
      const scaleX = node.scaleX();
      const scaleY = node.scaleY();
      const x = node.x();
      const y = node.y();

      setAnnotations((prev) =>
        prev.map((a) => {
          if (a.id !== id) return a;
          if (a.type === 'rect') {
            return {
              ...a,
              x,
              y,
              width: a.width * scaleX,
              height: a.height * scaleY,
            };
          }
          return a;
        }),
      );

      // Reset scale since we stored the new dimensions
      node.scaleX(1);
      node.scaleY(1);
    },
    [annotations],
  );

  // Focus text input after it renders, with a rAF delay so the canvas mousedown
  // event finishes before we steal focus. The editingReadyRef guards against
  // the onBlur handler deleting the annotation during this window.
  useEffect(() => {
    if (editingTextId && textInputRef.current) {
      editingReadyRef.current = false;
      requestAnimationFrame(() => {
        textInputRef.current?.focus();
        // Small delay before allowing blur to act — prevents the canvas
        // mousedown from immediately blurring & deleting the annotation
        setTimeout(() => {
          editingReadyRef.current = true;
        }, 150);
      });
    }
  }, [editingTextId]);

  // Handle text editing via overlay input — captures pre-edit state for undo
  const handleTextEdit = useCallback((id: string, newText: string) => {
    setAnnotations((prev) => {
      // Store pre-edit snapshot so undo can restore it
      if (preEditSnapshotRef.current) {
        setRedoStack([preEditSnapshotRef.current]);
        preEditSnapshotRef.current = null;
      }
      return prev.map((a) => (a.id === id && a.type === 'text' ? { ...a, text: newText } : a));
    });
    setEditingTextId(null);
  }, []);

  // Mouse handlers for drawing
  const handleMouseDown = useCallback(() => {
    if (!image) return;

    // Select tool: click to select annotation, click empty to deselect
    if (activeTool === 'select') {
      const stage = stageRef.current;
      if (!stage) return;
      const rawPos = stage.getPointerPosition();
      if (!rawPos) return;
      const target = stage.getIntersection(rawPos);
      if (target) {
        const node = findAnnotationNode(target);
        if (node) {
          const annotationId = node.getAttr('annotationId') as string;
          setSelectedAnnotationId(annotationId);
          return;
        }
      }
      // Clicked on empty space — deselect
      setSelectedAnnotationId(null);
      return;
    }

    const pos = getPointerPos();
    if (!pos) return;

    // Bug 3 fix: eraser walks up node tree to find annotationId
    if (activeTool === 'eraser') {
      const stage = stageRef.current;
      if (!stage) return;
      const rawPos = stage.getPointerPosition();
      if (!rawPos) return;
      const target = stage.getIntersection(rawPos);
      if (target) {
        const node = findAnnotationNode(target);
        if (node) {
          const annotationId = node.getAttr('annotationId') as string;
          setAnnotations((prev) => prev.filter((a) => a.id !== annotationId));
          setRedoStack([]);
        }
      }
      return;
    }

    // Bug 2 fix: text tool starts with empty text
    if (activeTool === 'text') {
      const id = generateId();
      const textAnnotation: TextAnnotation = {
        id,
        type: 'text',
        color: activeColor,
        x: pos.x,
        y: pos.y,
        text: '',
        fontSize,
      };
      pushAnnotation(textAnnotation);
      setEditingTextId(id);
      return;
    }

    // Number tool (lo-ceu): a single click drops a sequential, auto-colored
    // badge at the clicked point. Numbers don't renumber on delete — next is
    // always (highest existing) + 1; clearing the canvas resets the sequence.
    if (activeTool === 'number') {
      const number = nextBadgeNumber(annotations);
      const numberAnnotation: NumberAnnotation = {
        id: generateId(),
        type: 'number',
        color: badgeColorForNumber(number),
        x: pos.x,
        y: pos.y,
        number,
      };
      pushAnnotation(numberAnnotation);
      return;
    }

    const freehand: FreehandAnnotation | null =
      activeTool === 'freehand'
        ? {
            id: generateId(),
            type: 'freehand',
            color: activeColor,
            strokeWidth,
            points: [pos.x, pos.y],
          }
        : null;
    drawingRef.current = { start: pos, shape: freehand };
    if (freehand) setCurrentAnnotation(freehand);
  }, [
    image,
    activeTool,
    activeColor,
    strokeWidth,
    fontSize,
    getPointerPos,
    pushAnnotation,
    annotations,
  ]);

  /** The shape being drawn with its far end at `pos` (image coords). */
  const shapeTo = useCallback(
    (start: { x: number; y: number }, pos: { x: number; y: number }, prev: Annotation | null) => {
      const box = {
        x: Math.min(start.x, pos.x),
        y: Math.min(start.y, pos.y),
        width: Math.abs(pos.x - start.x),
        height: Math.abs(pos.y - start.y),
      };
      switch (activeTool) {
        case 'rect':
          return {
            id: 'drawing',
            type: 'rect',
            color: activeColor,
            strokeWidth,
            ...box,
          } as RectAnnotation;
        case 'numbered-rect': {
          // Preview in the badge color the rect will get on release (lo-kvc).
          const number = nextBadgeNumber(annotations);
          return {
            id: 'drawing',
            type: 'numbered-rect',
            color: badgeColorForNumber(number),
            strokeWidth,
            ...box,
            number,
          } as NumberedRectAnnotation;
        }
        case 'arrow':
          return {
            id: 'drawing',
            type: 'arrow',
            color: activeColor,
            strokeWidth,
            points: [start.x, start.y, pos.x, pos.y],
          } as ArrowAnnotation;
        case 'freehand': {
          if (prev?.type !== 'freehand') return prev;
          const pts = prev.points;
          if (pts[pts.length - 2] === pos.x && pts[pts.length - 1] === pos.y) return prev;
          return { ...prev, points: [...pts, pos.x, pos.y] };
        }
        default:
          return null;
      }
    },
    [activeTool, activeColor, strokeWidth, annotations],
  );

  const handleMouseMove = useCallback(() => {
    const drawing = drawingRef.current;
    if (!drawing) return;
    const pos = getPointerPos();
    if (!pos) return;
    const next = shapeTo(drawing.start, pos, drawing.shape);
    if (!next || next === drawing.shape) return;
    drawing.shape = next;
    setCurrentAnnotation(next);
  }, [getPointerPos, shapeTo]);

  /**
   * Finalize the drag from the pointer position AT RELEASE (lo-qwxg), not from
   * the last rendered preview. `pos` null = keep the shape as last moved.
   * Idempotent: the stage mouseup and the window mouseup both route here.
   */
  const finishDrawing = useCallback(
    (pos: { x: number; y: number } | null) => {
      const drawing = drawingRef.current;
      if (!drawing) return;
      drawingRef.current = null;
      setCurrentAnnotation(null);
      // No move since mousedown = a click, not a drag: nothing to draw.
      if (!drawing.shape) return;
      const shape = pos ? shapeTo(drawing.start, pos, drawing.shape) : drawing.shape;
      if (!shape) return;

      // lo-kvc: a numbered rectangle gets its badge number assigned on release
      // (from the live sequence), then notifies the form to open/focus with the
      // annotation number as context. Ignore stray sub-4px "rectangles".
      if (shape.type === 'numbered-rect') {
        if (shape.width < 4 && shape.height < 4) return;
        const number = nextBadgeNumber(annotations);
        pushAnnotation({
          ...shape,
          id: generateId(),
          number,
          color: badgeColorForNumber(number),
        });
        window.dispatchEvent(new CustomEvent('loupe:annotation-created', { detail: { number } }));
        return;
      }

      // Finalize the annotation with a real ID
      pushAnnotation({ ...shape, id: generateId() });
    },
    [shapeTo, pushAnnotation, annotations],
  );

  const handleMouseUp = useCallback(() => {
    finishDrawing(getPointerPos());
  }, [finishDrawing, getPointerPos]);

  // A drag released OFF the stage (over a panel resize handle, another panel,
  // the header…) never reaches the stage's mouseup — finalize it from the window
  // instead, clamped to the stage edge, so it isn't left as an unsaved preview
  // (lo-eq6h). A release on the stage is finalized by the stage first, so this
  // is then a no-op.
  const finishDrawingRef = useRef(finishDrawing);
  const getPointerPosRef = useRef(getPointerPos);
  useEffect(() => {
    finishDrawingRef.current = finishDrawing;
    getPointerPosRef.current = getPointerPos;
  }, [finishDrawing, getPointerPos]);
  useEffect(() => {
    const onWindowMouseUp = (e: MouseEvent) => {
      if (!drawingRef.current) return;
      const stage = stageRef.current;
      if (!stage) return;
      stage.setPointersPositions(e);
      finishDrawingRef.current(getPointerPosRef.current(true));
    };
    window.addEventListener('mouseup', onWindowMouseUp);
    return () => window.removeEventListener('mouseup', onWindowMouseUp);
  }, []);

  // Double-click on text annotation to edit inline (works with any tool)
  const handleDoubleClick = useCallback(() => {
    const stage = stageRef.current;
    if (!stage) return;
    const rawPos = stage.getPointerPosition();
    if (!rawPos) return;
    const target = stage.getIntersection(rawPos);
    if (target) {
      const node = findAnnotationNode(target);
      if (node) {
        const annotationId = node.getAttr('annotationId') as string;
        const annotation = annotations.find((a) => a.id === annotationId);
        if (annotation?.type === 'text') {
          // Capture pre-edit state for undo
          preEditSnapshotRef.current = [...annotations];
          setEditingTextId(annotationId);
        }
      }
    }
  }, [annotations]);

  // Cursor state for hover detection
  const [hoveredAnnotationId, setHoveredAnnotationId] = useState<string | null>(null);

  // Handle arrow endpoint drag — updates one end of the arrow
  const handleArrowEndpointDrag = useCallback(
    (id: string, endpoint: 'start' | 'end', x: number, y: number) => {
      setAnnotations((prev) =>
        prev.map((a) => {
          if (a.id !== id || a.type !== 'arrow') return a;
          const pts = [...a.points] as [number, number, number, number];
          if (endpoint === 'start') {
            pts[0] = x;
            pts[1] = y;
          } else {
            pts[2] = x;
            pts[3] = y;
          }
          return { ...a, points: pts };
        }),
      );
    },
    [],
  );

  const handleArrowEndpointDragEnd = useCallback(() => {
    // Push undo state after endpoint drag completes
    setRedoStack((prev) => [...prev, annotations]);
  }, [annotations]);

  // Render annotation shapes — draggable when select tool is active
  const renderAnnotation = (a: Annotation, isDraft = false) => {
    const isSelectable = activeTool === 'select' && !isDraft;
    const dragProps = isSelectable
      ? {
          draggable: true,
          onDragEnd: (e: Konva.KonvaEventObject<DragEvent>) => handleDragEnd(a.id, e.target),
          onTransformEnd: (e: Konva.KonvaEventObject<Event>) => handleTransformEnd(a.id, e.target),
          onMouseEnter: () => setHoveredAnnotationId(a.id),
          onMouseLeave: () => setHoveredAnnotationId(null),
        }
      : {};

    switch (a.type) {
      case 'rect':
        return (
          <Rect
            key={a.id}
            x={a.x}
            y={a.y}
            width={a.width}
            height={a.height}
            stroke={a.color}
            strokeWidth={a.strokeWidth ?? 3}
            annotationId={a.id}
            {...dragProps}
          />
        );
      case 'arrow': {
        const isSelected = isSelectable && selectedAnnotationId === a.id;
        return (
          <Group key={a.id}>
            <Arrow
              points={a.points}
              stroke={a.color}
              strokeWidth={a.strokeWidth ?? 3}
              fill={a.color}
              pointerLength={10}
              pointerWidth={8}
              hitStrokeWidth={20}
              annotationId={a.id}
              draggable={isSelectable}
              onDragEnd={
                isSelectable
                  ? (e: Konva.KonvaEventObject<DragEvent>) => handleDragEnd(a.id, e.target)
                  : undefined
              }
              onMouseEnter={isSelectable ? () => setHoveredAnnotationId(a.id) : undefined}
              onMouseLeave={isSelectable ? () => setHoveredAnnotationId(null) : undefined}
            />
            {/* Draggable endpoint anchors when selected */}
            {isSelected && (
              <>
                <Circle
                  x={a.points[0]}
                  y={a.points[1]}
                  radius={6}
                  fill="#ffffff"
                  stroke="#000000"
                  strokeWidth={1}
                  draggable
                  onDragMove={(e: Konva.KonvaEventObject<DragEvent>) => {
                    handleArrowEndpointDrag(a.id, 'start', e.target.x(), e.target.y());
                  }}
                  onDragEnd={handleArrowEndpointDragEnd}
                />
                <Circle
                  x={a.points[2]}
                  y={a.points[3]}
                  radius={6}
                  fill="#ffffff"
                  stroke="#000000"
                  strokeWidth={1}
                  draggable
                  onDragMove={(e: Konva.KonvaEventObject<DragEvent>) => {
                    handleArrowEndpointDrag(a.id, 'end', e.target.x(), e.target.y());
                  }}
                  onDragEnd={handleArrowEndpointDragEnd}
                />
              </>
            )}
          </Group>
        );
      }
      case 'freehand':
        return (
          <Line
            key={a.id}
            points={a.points}
            stroke={a.color}
            strokeWidth={a.strokeWidth ?? 3}
            hitStrokeWidth={20}
            lineCap="round"
            lineJoin="round"
            annotationId={a.id}
            {...dragProps}
          />
        );
      case 'text': {
        const displayText = a.text || 'Text';
        const fs = a.fontSize ?? DEFAULT_TEXT_SIZE;
        const lines = displayText.split('\n');
        const longestLine = lines.reduce(
          (longest, b) => (longest.length > b.length ? longest : b),
          '',
        );
        // sizes scale with the chosen font size (lo-h7t9)
        const textWidth = Math.max(longestLine.length * fs * 0.62 + 16, 40);
        const lineHeight = fs * 1.28;
        const textHeight = lines.length * lineHeight + 12;
        return (
          <Group key={a.id} x={a.x} y={a.y} annotationId={a.id} {...dragProps}>
            <Rect
              width={textWidth}
              height={textHeight}
              fill={a.color}
              cornerRadius={4}
              opacity={a.text ? 0.9 : 0.4}
            />
            <Text
              text={displayText}
              fill={a.color === '#ffffff' ? '#000000' : '#ffffff'}
              fontSize={fs}
              fontFamily={FONT_KONVA_UI}
              lineHeight={lineHeight / fs}
              padding={6}
              width={textWidth}
              opacity={a.text ? 1 : 0.5}
            />
          </Group>
        );
      }
      case 'number': {
        const radius = 14;
        return (
          <Group key={a.id} x={a.x} y={a.y} annotationId={a.id} {...dragProps}>
            <Circle radius={radius} fill={a.color} stroke="#ffffff" strokeWidth={2} />
            <Text
              text={String(a.number)}
              fill="#ffffff"
              fontSize={15}
              fontStyle="bold"
              fontFamily={FONT_KONVA_UI}
              align="center"
              verticalAlign="middle"
              width={radius * 2}
              height={radius * 2}
              offsetX={radius}
              offsetY={radius}
              listening={false}
            />
          </Group>
        );
      }
      case 'numbered-rect': {
        const radius = 13;
        return (
          <Group key={a.id} x={a.x} y={a.y} annotationId={a.id} {...dragProps}>
            <Rect
              width={a.width}
              height={a.height}
              stroke={a.color}
              strokeWidth={a.strokeWidth ?? 3}
            />
            {/* Number badge anchored at the top-left corner of the region. */}
            <Circle radius={radius} fill={a.color} stroke="#ffffff" strokeWidth={2} />
            <Text
              text={String(a.number)}
              fill="#ffffff"
              fontSize={14}
              fontStyle="bold"
              fontFamily={FONT_KONVA_UI}
              align="center"
              verticalAlign="middle"
              width={radius * 2}
              height={radius * 2}
              offsetX={radius}
              offsetY={radius}
              listening={false}
            />
          </Group>
        );
      }
    }
  };

  const editingAnnotation = editingTextId
    ? (annotations.find((a) => a.id === editingTextId) as TextAnnotation | undefined)
    : null;

  return (
    <div className="relative h-full w-full flex flex-col min-h-0" data-testid="capture-canvas">
      <div className="shrink-0 z-20 flex justify-center px-2 pt-2 pb-1 pointer-events-auto">
        <Toolbar
          activeTool={activeTool}
          activeColor={activeColor}
          strokeWidth={strokeWidth}
          fontSize={fontSize}
          onToolChange={setActiveTool}
          onColorChange={setActiveColor}
          onStrokeWidthChange={setStrokeWidth}
          onFontSizeChange={setFontSize}
          onClear={clearAll}
        />
      </div>

      <div
        ref={containerRef}
        className="capture-stage flex-1 min-h-0 relative overflow-hidden bg-shell-void"
      >
        <Stage
          ref={stageRef}
          width={stageSize.width}
          height={stageSize.height}
          onMouseDown={handleMouseDown}
          onMouseMove={handleMouseMove}
          onMouseUp={handleMouseUp}
          onDblClick={handleDoubleClick}
          style={{
            cursor:
              activeTool === 'select'
                ? hoveredAnnotationId
                  ? 'move'
                  : 'default'
                : activeTool === 'eraser'
                  ? 'cell'
                  : activeTool === 'text'
                    ? 'text'
                    : 'crosshair',
          }}
        >
          {/* Background image layer */}
          <Layer x={imageOffset.x} y={imageOffset.y} scaleX={scale} scaleY={scale}>
            {image && <KonvaImage image={image} />}
          </Layer>

          {/* Annotations layer */}
          <Layer x={imageOffset.x} y={imageOffset.y} scaleX={scale} scaleY={scale}>
            {annotations.map((a) => renderAnnotation(a))}
            {currentAnnotation && renderAnnotation(currentAnnotation, true)}
            {activeTool === 'select' && (
              <Transformer
                ref={transformerRef}
                boundBoxFunc={(oldBox, newBox) => {
                  // Prevent zero-size transforms
                  if (newBox.width < 5 || newBox.height < 5) return oldBox;
                  return newBox;
                }}
                anchorStroke="#ffffff"
                anchorFill="#000000"
                anchorSize={8}
                borderStroke="#ffffff"
                borderDash={[4, 4]}
              />
            )}
          </Layer>
        </Stage>

        {/* Text editing overlay — textarea for multi-line support */}
        {editingAnnotation && (
          <textarea
            ref={textInputRef}
            data-testid="text-edit-overlay"
            // Solid token bg: the `/90` opacity modifier is a no-op on our hex
            // CSS-var tokens, so the textarea fell back to the UA default white —
            // which hid the (light) text while typing (lo-uuts). Systemic: lo-hvep.
            className="absolute z-10 bg-loupe-bg text-loupe-text font-body border border-loupe-accent rounded px-2 py-1 outline-none resize-none shadow-lg"
            style={{
              left: editingAnnotation.x * scale + imageOffset.x,
              top: editingAnnotation.y * scale + imageOffset.y,
              minWidth: 120,
              maxWidth: 400,
              minHeight: 28,
              // overlay text matches the annotation's chosen size (lo-h7t9)
              fontSize: (editingAnnotation.fontSize ?? DEFAULT_TEXT_SIZE) * scale,
              lineHeight: 1.28,
            }}
            rows={Math.max(1, (editingAnnotation.text || '').split('\n').length)}
            defaultValue={editingAnnotation.text}
            onBlur={(e) => {
              // Guard: if the input wasn't ready yet (canvas mousedown stole focus), re-focus
              if (!editingReadyRef.current) {
                requestAnimationFrame(() => textInputRef.current?.focus());
                return;
              }
              const val = e.target.value.trim();
              if (val) {
                handleTextEdit(editingAnnotation.id, val);
              } else {
                // Remove empty text annotations
                setAnnotations((prev) => prev.filter((a) => a.id !== editingAnnotation.id));
                setEditingTextId(null);
              }
            }}
            onKeyDown={(e) => {
              // Shift+Enter inserts a new line (default textarea behavior — do nothing)
              if (e.key === 'Enter' && e.shiftKey) {
                return; // let the default newline insertion happen
              }
              // Enter alone commits
              if (e.key === 'Enter') {
                e.preventDefault();
                editingReadyRef.current = true;
                const val = (e.target as HTMLTextAreaElement).value.trim();
                if (val) {
                  handleTextEdit(editingAnnotation.id, val);
                } else {
                  setAnnotations((prev) => prev.filter((a) => a.id !== editingAnnotation.id));
                  setEditingTextId(null);
                }
              }
              if (e.key === 'Escape') {
                e.preventDefault();
                editingReadyRef.current = true;
                if (!editingAnnotation.text) {
                  setAnnotations((prev) => prev.filter((a) => a.id !== editingAnnotation.id));
                }
                setEditingTextId(null);
              }
            }}
          />
        )}
      </div>
    </div>
  );
}
