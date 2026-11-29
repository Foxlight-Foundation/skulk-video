export interface SkulkMarkProps {
  /** Square edge in pixels; the mark scales to it. */
  size?: number | undefined;
  /** An accessible name. Without one the mark is decorative and hidden. */
  title?: string | undefined;
  /** Set by styled-components when the mark is wrapped, so a caller can colour it. */
  className?: string | undefined;
  'data-testid'?: string | undefined;
}
