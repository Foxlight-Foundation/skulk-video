import type { ReactNode } from 'react';

export interface SelectProps {
  /** Mono label before the value: `audio`. */
  label?: string | undefined;
  /** The current value as shown. */
  value: ReactNode;
  /** Mono note after the value. */
  meta?: string | undefined;
  /** Whether the menu is open; the caller owns it. */
  open: boolean;
  onToggle: () => void;
  /** `Option`s, shown while open. */
  children?: ReactNode;
  /**
   * Opens the menu in the flow, pushing what follows down, instead of over
   * it: a long list inside a scrolling panel (the graph's editors) scrolls
   * with the panel rather than being cut off at its edge.
   */
  inline?: boolean | undefined;
  /** Accessible name of the trigger. */
  'aria-label'?: string;
  'data-testid'?: string;
}

export interface OptionProps {
  selected?: boolean;
  /** Mono note on the right. */
  meta?: string | undefined;
  onSelect: () => void;
  children: ReactNode;
}
