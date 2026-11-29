import type { ReactNode } from 'react';

export interface PromptSurfaceProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  /** Mono header label: `Shot 01 · untitled`. */
  label?: string;
  /** Mono header note on the right: `draft saved`. */
  meta?: string | undefined;
  /** The longest prompt the child accepts. Past nine tenths of it, the header counts. */
  maxChars?: number | undefined;
  /** How the bound is counted; the child counts code points, not UTF-16 units. */
  countChars?: ((value: string) => number) | undefined;
  /** Model-structured prompt: mono at 12.5px instead of sans at reading size. */
  structured?: boolean;
  /** Minimum height of the writing area in pixels. */
  minHeight?: number;
  /** Accessible name of the writing area. */
  'aria-label'?: string;
  /** Focus the writing area on mount, with the caret after the text. */
  autoFocus?: boolean | undefined;
  /** An input method began composing in the writing area. */
  onCompositionStart?: (() => void) | undefined;
  /** The composition ended; the writing area's text as it stands. */
  onCompositionEnd?: ((value: string) => void) | undefined;
  /** Reference chips, the slate and actions beneath the writing area. */
  children?: ReactNode;
  'data-testid'?: string;
}
