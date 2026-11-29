import type { ReactNode } from 'react';

export interface MetaBadgeProps {
  /** Mono facts: `5 NODES · 4 WIRES`, `SUCCEEDED · 5 H AGO`. */
  children: ReactNode;
  'data-testid'?: string;
}
