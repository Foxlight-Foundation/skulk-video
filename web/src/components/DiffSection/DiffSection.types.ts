import type { ReactNode } from 'react';

/** `pending` awaits a decision, `accepted` is taken, `flagged` was added against the user's word. */
export type DiffState = 'pending' | 'accepted' | 'flagged';

export interface DiffSectionProps {
  /** The structured prompt section: `integrated_multimodal_description`. */
  name: string;
  state?: DiffState;
  /** Why it is flagged: `ADDED · you said "no music"`. */
  note?: string | undefined;
  /** The section text, with `Ins` around inserted phrases. */
  children: ReactNode;
  onAccept?: (() => void) | undefined;
  onKeep?: (() => void) | undefined;
  onDrop?: (() => void) | undefined;
  'data-testid'?: string;
}

export interface InsProps {
  children: ReactNode;
}
