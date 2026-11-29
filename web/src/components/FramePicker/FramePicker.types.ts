export type AspectRatio = '16:9' | '9:16' | '1:1' | '4:3';

/** The rendered frame in pixels, when the exact size is known: `{ width: 1344, height: 768 }`. */
export interface FrameSize {
  width: number;
  height: number;
}

/** A frame: one of the picker's ratios, or the exact rendered size. */
export type Frame = AspectRatio | FrameSize;

export interface FramePickerProps {
  /** The preset in force, or null for a custom frame (an exact size, or a ratio outside the presets), which selects none. */
  value: AspectRatio | null;
  /** The pixel size the ratio resolves to on the card: `1344×768`. */
  size?: string | undefined;
  onChange: (value: AspectRatio) => void;
  'data-testid'?: string;
}
