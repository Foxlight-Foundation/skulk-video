import type { AspectRatio, Frame } from './FramePicker.types';

const ratioCss: Record<AspectRatio, string> = { '16:9': '16 / 9', '9:16': '9 / 16', '1:1': '1 / 1', '4:3': '4 / 3' };

/**
 * The CSS `aspect-ratio` of a frame. The planner rounds a ratio to the
 * model's grid (16:9 becomes 1344×768, which is 1.75), so a viewport sized
 * from the exact render keeps every row and column instead of cropping.
 */
export const frameCss = (frame: Frame): string =>
  typeof frame === 'string' ? ratioCss[frame] : `${String(frame.width)} / ${String(frame.height)}`;

/** The frame's name for data attributes: `16:9`, or `1344:768` for an exact size. */
export const frameName = (frame: Frame): string =>
  typeof frame === 'string' ? frame : `${String(frame.width)}:${String(frame.height)}`;

/** The frame's width over its height, for sizing a stage from a height budget. */
export const frameRatio = (frame: Frame): number => {
  const [width, height] = frameCss(frame).split(' / ').map(Number);
  return width !== undefined && height !== undefined && height > 0 ? width / height : 16 / 9;
};
