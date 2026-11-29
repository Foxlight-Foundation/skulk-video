import type { ReactNode } from 'react';

export interface TooltipProps {
  /** The hover label. */
  children: ReactNode;
  /** Optional mono shortcut after the label, such as `⌘↵`. */
  shortcut?: string | undefined;
  /** Identifies the tip so a control can reference it with `aria-describedby`. */
  id?: string;
  'data-testid'?: string;
}
