import Konva from 'konva';
import type { Annotation } from './types';
import { DEFAULT_TEXT_SIZE } from './types';
import { FONT_KONVA_UI } from '../../lib/fonts';

/**
 * Flatten the slot mounted on the live Konva stage (lo-srtz).
 *
 * The stage is panel-sized and letterboxes the screenshot, so a whole-stage
 * `toDataURL()` saved transparent bands around a wide or tall image, at stage
 * scale. Export only the background image's rect instead, at the image's
 * native resolution (pixelRatio = 1 / display scale). Annotations live on a
 * layer with the same transform, so they land exactly where they were drawn.
 */
export function flattenStage(stage: Konva.Stage): string {
  const node = stage.findOne<Konva.Image>('Image');
  if (!node || !node.image()) return stage.toDataURL({ pixelRatio: 1 });
  const rect = node.getClientRect();
  // An unsized Konva.Image takes its bitmap's size, so width() is native px.
  const nativeWidth = node.width();
  return stage.toDataURL({
    x: rect.x,
    y: rect.y,
    width: rect.width,
    height: rect.height,
    pixelRatio: nativeWidth / rect.width,
  });
}

/**
 * Flatten a canvas slot that is NOT currently mounted (lo-eg78).
 *
 * Only the active slot lives on the visible Konva stage, so `stage.toDataURL()`
 * can't produce a PNG for the others. This builds a throwaway offscreen stage
 * the size of the image (scale 1, no letterbox — lo-srtz) and draws the same
 * shapes in image coordinates, so an inactive slot's PNG matches what
 * flattenStage produces had it been active. Keep the shape geometry in step
 * with CaptureCanvas.renderAnnotation.
 */
export async function flattenSlot(
  imageDataUrl: string,
  annotations: Annotation[],
): Promise<string> {
  const image = await loadImage(imageDataUrl);

  const container = document.createElement('div');
  container.style.position = 'fixed';
  container.style.left = '-100000px';
  container.style.top = '0';
  document.body.appendChild(container);

  const stage = new Konva.Stage({ container, width: image.width, height: image.height });
  try {
    const layer = new Konva.Layer();
    layer.add(new Konva.Image({ image }));
    for (const a of annotations) {
      layer.add(annotationNode(a));
    }
    stage.add(layer);
    layer.draw();
    return stage.toDataURL({ pixelRatio: 1 });
  } finally {
    stage.destroy();
    container.remove();
  }
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new window.Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Failed to load slot image'));
    img.src = src;
  });
}

function annotationNode(a: Annotation): Konva.Shape | Konva.Group {
  switch (a.type) {
    case 'rect':
      return new Konva.Rect({
        x: a.x,
        y: a.y,
        width: a.width,
        height: a.height,
        stroke: a.color,
        strokeWidth: a.strokeWidth ?? 3,
      });
    case 'arrow':
      return new Konva.Arrow({
        points: a.points,
        stroke: a.color,
        strokeWidth: a.strokeWidth ?? 3,
        fill: a.color,
        pointerLength: 10,
        pointerWidth: 8,
      });
    case 'freehand':
      return new Konva.Line({
        points: a.points,
        stroke: a.color,
        strokeWidth: a.strokeWidth ?? 3,
        lineCap: 'round',
        lineJoin: 'round',
      });
    case 'text': {
      const displayText = a.text || 'Text';
      const fs = a.fontSize ?? DEFAULT_TEXT_SIZE;
      const lines = displayText.split('\n');
      const longestLine = lines.reduce(
        (longest, b) => (longest.length > b.length ? longest : b),
        '',
      );
      const textWidth = Math.max(longestLine.length * fs * 0.62 + 16, 40);
      const lineHeight = fs * 1.28;
      const textHeight = lines.length * lineHeight + 12;
      const group = new Konva.Group({ x: a.x, y: a.y });
      group.add(
        new Konva.Rect({
          width: textWidth,
          height: textHeight,
          fill: a.color,
          cornerRadius: 4,
          opacity: a.text ? 0.9 : 0.4,
        }),
      );
      group.add(
        new Konva.Text({
          text: displayText,
          fill: a.color === '#ffffff' ? '#000000' : '#ffffff',
          fontSize: fs,
          fontFamily: FONT_KONVA_UI,
          lineHeight: lineHeight / fs,
          padding: 6,
          width: textWidth,
          opacity: a.text ? 1 : 0.5,
        }),
      );
      return group;
    }
    case 'number': {
      const group = new Konva.Group({ x: a.x, y: a.y });
      group.add(...badge(a.number, a.color, 14, 15));
      return group;
    }
    case 'numbered-rect': {
      const group = new Konva.Group({ x: a.x, y: a.y });
      group.add(
        new Konva.Rect({
          width: a.width,
          height: a.height,
          stroke: a.color,
          strokeWidth: a.strokeWidth ?? 3,
        }),
      );
      group.add(...badge(a.number, a.color, 13, 14));
      return group;
    }
  }
}

function badge(n: number, color: string, radius: number, fontSize: number): Konva.Shape[] {
  return [
    new Konva.Circle({ radius, fill: color, stroke: '#ffffff', strokeWidth: 2 }),
    new Konva.Text({
      text: String(n),
      fill: '#ffffff',
      fontSize,
      fontStyle: 'bold',
      fontFamily: FONT_KONVA_UI,
      align: 'center',
      verticalAlign: 'middle',
      width: radius * 2,
      height: radius * 2,
      offsetX: radius,
      offsetY: radius,
    }),
  ];
}
