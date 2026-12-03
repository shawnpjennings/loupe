export type AnnotationTool =
  | 'select'
  | 'rect'
  | 'arrow'
  | 'text'
  | 'freehand'
  | 'eraser'
  | 'number'
  | 'numbered-rect';

export type AnnotationType = 'rect' | 'arrow' | 'text' | 'freehand' | 'number' | 'numbered-rect';

export interface BaseAnnotation {
  id: string;
  type: AnnotationType;
  color: string;
  strokeWidth?: number;
}

export interface RectAnnotation extends BaseAnnotation {
  type: 'rect';
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface ArrowAnnotation extends BaseAnnotation {
  type: 'arrow';
  points: [number, number, number, number]; // [x1, y1, x2, y2]
}

export interface TextAnnotation extends BaseAnnotation {
  type: 'text';
  x: number;
  y: number;
  text: string;
  /** Font size in px for this text annotation (lo-h7t9). Defaults to DEFAULT_TEXT_SIZE. */
  fontSize?: number;
}

/** Default canvas text size (px), and the slider range for the text-size control. */
export const DEFAULT_TEXT_SIZE = 16;
export const TEXT_SIZE_MIN = 10;
export const TEXT_SIZE_MAX = 48;

export interface FreehandAnnotation extends BaseAnnotation {
  type: 'freehand';
  points: number[]; // flat array: [x1, y1, x2, y2, ...]
}

/** Click-to-annotate marker (lo-ceu): a numbered, colored badge at x/y. */
export interface NumberAnnotation extends BaseAnnotation {
  type: 'number';
  x: number;
  y: number;
  number: number;
}

/** Numbered region (lo-kvc): a drawn rectangle with a numbered corner badge. */
export interface NumberedRectAnnotation extends BaseAnnotation {
  type: 'numbered-rect';
  x: number;
  y: number;
  width: number;
  height: number;
  number: number;
}

export type Annotation =
  | RectAnnotation
  | ArrowAnnotation
  | TextAnnotation
  | FreehandAnnotation
  | NumberAnnotation
  | NumberedRectAnnotation;

/** Annotations that carry a sequential badge number (lo-ceu point + lo-kvc rect). */
export type NumberedAnnotation = NumberAnnotation | NumberedRectAnnotation;

/** Next badge number across all numbered annotations — shared sequence, no renumber. */
export function nextBadgeNumber(annotations: Annotation[]): number {
  const highest = annotations.reduce(
    (max, a) =>
      (a.type === 'number' || a.type === 'numbered-rect') && a.number > max ? a.number : max,
    0,
  );
  return highest + 1;
}

export const ANNOTATION_COLORS = [
  '#ef4444', // red (default)
  '#eab308', // yellow
  '#22c55e', // green
  '#3b82f6', // blue
  '#ffffff', // white
] as const;

export const DEFAULT_COLOR = ANNOTATION_COLORS[0];

/**
 * 12-color cycling palette for numbered annotation badges (lo-ceu). Badge color
 * is assigned automatically by number — no color wheel in the annotation path.
 * #1 blue, #2 green, #3 red (matches the lo-kvc mockup), then 9 more distinct.
 */
export const BADGE_COLORS = [
  '#3b82f6', // 1 blue
  '#22c55e', // 2 green
  '#ef4444', // 3 red
  '#f59e0b', // 4 amber
  '#8b5cf6', // 5 violet
  '#ec4899', // 6 pink
  '#14b8a6', // 7 teal
  '#f97316', // 8 orange
  '#06b6d4', // 9 cyan
  '#84cc16', // 10 lime
  '#d946ef', // 11 fuchsia
  '#6366f1', // 12 indigo
] as const;

/** Badge color for a 1-based annotation number, cycling every 12. */
export function badgeColorForNumber(n: number): string {
  return BADGE_COLORS[(n - 1) % BADGE_COLORS.length];
}

/** The annotations on the stage right now, tagged with the image they belong to (lo-ho8e). */
export interface LiveAnnotations {
  imageDataUrl: string | null;
  annotations: Annotation[];
}

export interface CanvasActions {
  undo: () => void;
  redo: () => void;
  clearAll: () => void;
  canUndo: boolean;
  canRedo: boolean;
}

export const TOOL_SHORTCUTS: Record<string, AnnotationTool> = {
  v: 'select',
  r: 'rect',
  a: 'arrow',
  t: 'text',
  f: 'freehand',
  e: 'eraser',
  n: 'number',
  b: 'numbered-rect',
};
