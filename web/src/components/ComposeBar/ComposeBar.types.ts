import type { ReactNode } from 'react';

export interface ComposeBarProps {
  /** The prompt, one line, cut with an ellipsis. */
  prompt: string;
  /** Mono facts under it: `i2va`, `4 s`, `16:9`, `4 steps`, `seed 7`. */
  facts: readonly string[];
  /** A live fact in amber at the end: `guide running`. */
  liveFact?: string | undefined;
  /** What changed since the last take, as mono facts on a second line; nothing hides the line. */
  diff?: readonly string[] | undefined;
  /** The last plan or render refusal, kept under the facts until the next edit. */
  refusal?: string | null | undefined;
  /** Plan and Render, on the right. */
  actions?: ReactNode;
  'data-testid'?: string;
}
