import type { ReactNode } from 'react';

export interface AppShellProps {
  /** The one radial glow at the page's top right; off on the graph, which has its dot grid. */
  glow?: boolean;
  /** The top bar, rendered above the page body. */
  bar?: ReactNode;
  /** The fixed legal line at the bottom left, when the screen carries one. */
  footer?: ReactNode;
  /** The page body; screens set their own gutters. */
  children: ReactNode;
  'data-testid'?: string;
}
