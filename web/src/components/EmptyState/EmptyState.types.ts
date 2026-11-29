import type { ReactNode } from 'react';

export interface EmptyStateProps {
  title: string;
  body?: ReactNode;
  /** Label of the one optional action, such as `Browse library`. */
  action?: string | undefined;
  onAction?: (() => void) | undefined;
  /** Dashed border and no fill: a drop target or an empty slot. */
  dashed?: boolean;
  'data-testid'?: string;
}
