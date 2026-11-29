/** Where a pointer lands on the painting, in the take's own pixels. */
export const canvasPoint = (clientX: number, clientY: number, box: { left: number; top: number; width: number; height: number }, width: number, height: number): { x: number; y: number } => ({
  x: Math.min(width, Math.max(0, ((clientX - box.left) / Math.max(1, box.width)) * width)),
  y: Math.min(height, Math.max(0, ((clientY - box.top) / Math.max(1, box.height)) * height)),
});

/** A brush's radius in the take's pixels, from its size as a share of the frame's short edge. */
export const brushRadius = (share: number, width: number, height: number): number => Math.max(1, (share * Math.min(width, height)) / 2);

/**
 * The mask the engine reads, from the painting's pixels: white wherever
 * anything was painted, black elsewhere, every pixel opaque. The engine
 * reads the red channel, so a fully white or fully black pixel is the
 * only answer it can misread neither way.
 */
export const maskPixels = (painting: Uint8ClampedArray): Uint8ClampedArray<ArrayBuffer> => {
  const mask = new Uint8ClampedArray(painting.length);
  for (let at = 0; at < painting.length; at += 4) {
    const value = (painting[at + 3] ?? 0) > 0 ? 255 : 0;
    mask[at] = value;
    mask[at + 1] = value;
    mask[at + 2] = value;
    mask[at + 3] = 255;
  }
  return mask;
};

/** How much of the frame is painted, 0 to 1. */
export const paintedShare = (painting: Uint8ClampedArray): number => {
  const pixels = painting.length / 4;
  if (pixels === 0) {
    return 0;
  }
  let painted = 0;
  for (let at = 3; at < painting.length; at += 4) {
    if ((painting[at] ?? 0) > 0) {
      painted += 1;
    }
  }
  return painted / pixels;
};
