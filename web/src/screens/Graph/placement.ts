/** Room an ordinary editor needs under or over its node before it moves. */
export const EDITOR_ROOM = 220;

/** Room a tall editor (quality, follows, region) needs to open whole rather than scroll. */
export const TALL_EDITOR_ROOM = 420;

/** Where a node's editor opens, in the canvas frame's pixels. */
export interface EditorPlace {
  x: number;
  y: number;
  /** How the panel hangs from (x, y): down from its top-left, or up from its bottom-left. */
  placement: 'below' | 'above';
}

/** The node being edited, as rendered in the frame, and the editor's needs. */
export interface EditorPlaceInput {
  left: number;
  top: number;
  right: number;
  bottom: number;
  frameWidth: number;
  frameHeight: number;
  /** The editor's width in pixels. */
  width: number;
  /** A tall editor moves beside the node rather than scroll in a short gap. */
  tall: boolean;
}

/**
 * Where a node's editor opens: under the node when the frame has room there,
 * above it when it has room there instead. A tall editor with room on
 * neither side opens beside the node, on the side with room, from the top
 * of the node or as high as the frame needs. Otherwise the editor takes the
 * larger side and its body scrolls.
 */
export const editorPlace = ({ left, top, right, bottom, frameWidth, frameHeight, width, tall }: EditorPlaceInput): EditorPlace => {
  const below = frameHeight - (bottom + 12);
  const above = top - 12;
  const need = tall ? TALL_EDITOR_ROOM : EDITOR_ROOM;
  if (below >= need) {
    return { x: left, y: bottom + 12, placement: 'below' };
  }
  if (above >= need) {
    return { x: left, y: top - 12, placement: 'above' };
  }
  if (tall) {
    const rightRoom = frameWidth - (right + 12);
    const leftRoom = left - 12;
    if (rightRoom >= width + 12 || leftRoom >= width + 12) {
      const y = Math.max(12, Math.min(top, frameHeight - need - 12));
      return { x: rightRoom >= width + 12 ? right + 12 : left - 12 - width, y, placement: 'below' };
    }
  }
  return above > below ? { x: left, y: top - 12, placement: 'above' } : { x: left, y: bottom + 12, placement: 'below' };
};
