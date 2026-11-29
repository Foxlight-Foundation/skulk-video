/** The card's frame grid: frames come in multiples of `multiple` plus `offset`. */
export interface FrameGrid {
  multiple: number;
  offset: number;
}

export interface LengthSliderProps {
  /** Clip length in seconds. */
  value: number;
  min?: number;
  max?: number;
  /** Frames per second, for the derived frame count. */
  fps?: number;
  /** The card's frame grid; MiniMax H3's by default. */
  grid?: FrameGrid;
  onChange: (seconds: number) => void;
  'data-testid'?: string;
}
