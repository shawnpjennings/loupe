import { describe, it, expect } from 'vitest';
import { shouldAutoSaveCanvas, annotationsSignature, mergeSavedImages } from './canvasSave';

/**
 * lo-2nxe — Create used to auto-save the canvas only when `savedImages` was
 * empty, so any already-saved image (an upload, or an earlier save of a
 * *different* slot) silently suppressed saving the image actually on screen.
 * The question is per-slot, not per-collection.
 */
describe('shouldAutoSaveCanvas', () => {
  it('saves an unsaved canvas slot when nothing else is saved', () => {
    expect(
      shouldAutoSaveCanvas({ hasCanvasImage: true, activeSlotId: 'slot-1', savedSlotIds: [] }),
    ).toBe(true);
  });

  it('saves an unsaved slot even when another slot is already saved (the lo-2nxe bug)', () => {
    expect(
      shouldAutoSaveCanvas({
        hasCanvasImage: true,
        activeSlotId: 'slot-2',
        savedSlotIds: ['slot-1'],
      }),
    ).toBe(true);
  });

  it('does not re-save a slot that was already saved (no duplicate attach)', () => {
    expect(
      shouldAutoSaveCanvas({
        hasCanvasImage: true,
        activeSlotId: 'slot-1',
        savedSlotIds: ['slot-1'],
      }),
    ).toBe(false);
  });

  it('does not save when the canvas is empty', () => {
    expect(
      shouldAutoSaveCanvas({ hasCanvasImage: false, activeSlotId: null, savedSlotIds: [] }),
    ).toBe(false);
  });

  it('does not save when there is no active slot to attribute the image to', () => {
    expect(
      shouldAutoSaveCanvas({ hasCanvasImage: true, activeSlotId: null, savedSlotIds: [] }),
    ).toBe(false);
  });
});

describe('annotationsSignature (lo-8az5)', () => {
  it('matches for equal content, even when the arrays are different objects', () => {
    const a = [{ id: 'r1', type: 'rect', x: 1, y: 2 }];
    expect(annotationsSignature(a)).toBe(annotationsSignature([{ id: 'r1', type: 'rect', x: 1, y: 2 }]));
  });

  it('differs once an annotation is added', () => {
    const a = [{ id: 'r1' }];
    expect(annotationsSignature(a)).not.toBe(annotationsSignature([...a, { id: 'r2' }]));
  });
});

describe('mergeSavedImages (lo-8az5)', () => {
  const img = (n: string) => ({ path: `docs/ticket_images/${n}.png`, markdownLink: `![${n}](${n})` });

  it('replaces a re-saved slot in place and reports the old file as superseded', () => {
    const out = mergeSavedImages([img('a'), img('b')], [
      { previousPath: img('a').path, result: img('a2') },
    ]);
    expect(out.images).toEqual([img('a2'), img('b')]);
    expect(out.superseded).toEqual([img('a').path]);
  });

  it('appends a first-time save with nothing superseded', () => {
    const out = mergeSavedImages([img('a')], [{ result: img('c') }]);
    expect(out.images).toEqual([img('a'), img('c')]);
    expect(out.superseded).toEqual([]);
  });

  it('appends when the earlier chip was already removed, and still retires the old file', () => {
    const out = mergeSavedImages([img('b')], [{ previousPath: img('a').path, result: img('a2') }]);
    expect(out.images).toEqual([img('b'), img('a2')]);
    expect(out.superseded).toEqual([img('a').path]);
  });

  it('leaves uploads and other slots untouched', () => {
    const upload = img('upload');
    const out = mergeSavedImages([upload, img('a')], [{ previousPath: img('a').path, result: img('a2') }]);
    expect(out.images[0]).toBe(upload);
  });
});
