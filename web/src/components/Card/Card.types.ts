import type { ReactNode } from 'react';

export interface CardProps {
  /** A job in progress: the 3px amber rail and the live border. */
  live?: boolean;
  /** A popover surface: ridge 2 with the deeper shadow. */
  raised?: boolean;
  /** Corner radius; the card radius (16) by default, hero cards use 20. */
  radius?: 'card' | 'hero' | 'xl';
  /** Inner padding, as CSS; 22px by default. */
  padding?: string;
  /** Rendered element; `div` by default. */
  as?: 'div' | 'section' | 'article' | 'li';
  children?: ReactNode;
  'data-testid'?: string;
}
