import type { ReactNode } from 'react';

export interface SlateFieldProps {
  /** Mono uppercase label: `mode`, `length`, `seed`. */
  label: string;
  /** The read-out value: `4 s · 107 fr`. */
  value: ReactNode;
  /** Amber suffix, such as `⟳` for a seed that will change. */
  accent?: ReactNode;
  /** Opens the field's editor; the field is a button when given. */
  onClick?: (() => void) | undefined;
  'data-testid'?: string;
}

export interface SlateProps {
  /** `SlateField`s. */
  children: ReactNode;
  'data-testid'?: string;
}
