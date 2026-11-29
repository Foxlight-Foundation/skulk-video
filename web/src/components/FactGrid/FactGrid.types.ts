import type { ReactNode } from 'react';

export interface Fact {
  /** Mono uppercase label: `MODE`, `CANVAS`, `HOST`. */
  label: string;
  /** The value: `text → video + audio`, `1344×768`. */
  value: ReactNode;
  /** A mono note after the value: `int8`. */
  meta?: string | undefined;
}

export interface FactGridProps {
  items: readonly Fact[];
  /** One or two columns; two by default. */
  columns?: 1 | 2;
  /** Value size: `md` (13px, semibold) for plan cards, `sm` (12px) inside nodes and inspectors. */
  size?: 'sm' | 'md';
  'data-testid'?: string;
}
