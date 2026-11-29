import type { ReactNode } from 'react';

export interface Crumb {
  label: string;
  /** Navigates; the last crumb is the page and takes none. */
  onClick?: (() => void) | undefined;
}

export interface CrumbsProps {
  /** The trail, first to current: `Renders › Shot 01 › take 4`. */
  items: readonly Crumb[];
  /** A `MetaBadge` after the trail: `SUCCEEDED · 5 H AGO`. */
  badge?: ReactNode;
  'data-testid'?: string;
}
