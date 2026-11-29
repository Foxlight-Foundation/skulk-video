import type { FrameGrid } from './LengthSlider.types';

/** MiniMax H3's grid: 17k plus 5 frames at 24 fps. */
export const H3_GRID: FrameGrid = { multiple: 17, offset: 5 };

/**
 * Frames the plan will render for `seconds` at `fps`: the requested frames
 * rounded up onto the grid, the same ceiling the child's planning applies,
 * so the readout and the plan agree. A grid multiple of one is plain frames.
 */
export const frameCount = (seconds: number, fps: number, grid: FrameGrid = H3_GRID): number => {
  const frames = Math.round(seconds * fps);
  if (grid.multiple <= 1) {
    return frames;
  }
  const k = Math.max(1, Math.ceil((frames - grid.offset) / grid.multiple));
  return k * grid.multiple + grid.offset;
};
