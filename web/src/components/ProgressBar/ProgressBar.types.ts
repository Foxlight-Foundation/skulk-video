export interface ProgressBarProps {
  /** Progress from 0 to 100; ignored while indeterminate. */
  value?: number;
  /** No known fraction: an amber sweep instead of a fill. */
  indeterminate?: boolean;
  /** Track height in pixels; 4 by default, 3 for compact rows. */
  height?: number;
  /** Accessible name for the progress, such as `Rendering shot 01`. */
  'aria-label'?: string;
  'data-testid'?: string;
}
