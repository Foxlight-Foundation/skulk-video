import type { ReactNode } from 'react';

export interface SectionLabelProps {
  /** The label text, shown mono, uppercase, tracked: `SHOT 01 · UNTITLED`. */
  children: ReactNode;
  /** Optional right-aligned mono link or count, in starlight. */
  right?: ReactNode;
  /** Heading level for the label element; a plain div by default. */
  as?: 'div' | 'h2' | 'h3';
  'data-testid'?: string;
}
