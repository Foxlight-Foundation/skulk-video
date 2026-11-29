import type { RefObject } from 'react';

export interface SearchFieldProps {
  value: string;
  onChange: (value: string) => void;
  /** `Search assets`. */
  placeholder?: string;
  /** Shown at the right in quiet mono: `⌘F`. */
  shortcut?: string | undefined;
  /** The input, for a screen that focuses it on its shortcut. */
  inputRef?: RefObject<HTMLInputElement | null> | undefined;
  /** Accessible name; the placeholder otherwise. */
  'aria-label'?: string;
  'data-testid'?: string;
}
