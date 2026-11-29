import type { ReactNode } from 'react';

/** `starlight` for the quiet verb, `foxlight` for the one that changes the fleet. */
export type ActionPillTone = 'starlight' | 'foxlight';

export interface ActionPillProps {
  tone?: ActionPillTone;
  /** Mono uppercase verb with its fact: `RESIDENT · EVICT`, `PLACE · ~2 MIN`. */
  children: ReactNode;
  disabled?: boolean;
  onClick: () => void;
  'aria-label'?: string;
  'data-testid'?: string;
}
