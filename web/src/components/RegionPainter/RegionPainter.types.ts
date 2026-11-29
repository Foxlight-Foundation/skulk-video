export interface RegionPainterProps {
  /** The take's clip; the operator paints over any of its frames. */
  video: URL;
  /** The take's frame size in pixels; the mask is painted at exactly this size. */
  width: number;
  height: number;
  /** A mask is on its way to the library; the painter holds still. */
  busy?: boolean;
  /** The painted mask, a PNG at the take's size: white is regenerated. */
  onUse: (mask: Blob) => void;
  onCancel: () => void;
  /** `region` regenerates part of a take (H3); `inpaint` paints an LTX inpainting mask. */
  purpose?: 'region' | 'inpaint';
}

/** What the brush does: adds to the region or takes from it. */
export type BrushTool = 'paint' | 'erase';
