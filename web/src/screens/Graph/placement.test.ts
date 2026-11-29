import { describe, expect, it } from 'vitest';
import { editorPlace, type EditorPlaceInput } from './placement';

const node = (over: Partial<EditorPlaceInput> = {}): EditorPlaceInput => ({
  left: 700,
  top: 180,
  right: 980,
  bottom: 560,
  frameWidth: 1440,
  frameHeight: 720,
  width: 420,
  tall: false,
  ...over,
});

describe('where a node editor opens', () => {
  it('hangs under the node when there is room, over it when there is room there instead', () => {
    expect(editorPlace(node({ bottom: 300 }))).toEqual({ x: 700, y: 312, placement: 'below' });
    expect(editorPlace(node({ top: 400, bottom: 600 }))).toEqual({ x: 700, y: 388, placement: 'above' });
  });

  it('opens a tall editor beside the node when neither side holds it whole', () => {
    // 148 px under, 168 over: a short editor takes the larger side and scrolls.
    expect(editorPlace(node())).toEqual({ x: 700, y: 168, placement: 'above' });
    // A tall one moves beside the node, on the side with room.
    expect(editorPlace(node({ tall: true }))).toEqual({ x: 992, y: 180, placement: 'below' });
    expect(editorPlace(node({ tall: true, left: 900, right: 1180 }))).toEqual({ x: 468, y: 180, placement: 'below' });
    // Raised as far as it needs to open whole.
    expect(editorPlace(node({ tall: true, top: 400, bottom: 700, frameHeight: 720 }))).toEqual({ x: 992, y: 288, placement: 'below' });
  });

  it('keeps a tall editor on the larger side when there is no room beside the node either', () => {
    expect(editorPlace(node({ tall: true, left: 200, right: 1240 }))).toEqual({ x: 200, y: 168, placement: 'above' });
  });
});
