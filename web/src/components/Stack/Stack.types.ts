import type { ReactNode } from 'react';
import type { theme } from '../../theme/theme';

/** Spacing steps of the theme's scale. */
export type SpaceStep = keyof typeof theme.space;

export interface StackProps {
  /** Layout direction; a column stacks children top to bottom. */
  direction?: 'row' | 'column';
  /** Gap between children, as a theme spacing step. */
  gap?: SpaceStep;
  /** Cross-axis alignment. */
  align?: 'start' | 'center' | 'end' | 'stretch';
  /** Main-axis distribution. */
  justify?: 'start' | 'center' | 'end' | 'between';
  /** Allow children to wrap onto further lines. */
  wrap?: boolean;
  /** Rendered element; `div` by default. */
  as?: 'div' | 'section' | 'nav' | 'ul' | 'li' | 'header' | 'footer';
  children?: ReactNode;
  /** Passed through for tests and analytics; never used for styling. */
  'data-testid'?: string;
}
