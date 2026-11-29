/** As on a render card: queued waits, cancelled was stopped, uncertain may not have started. */
export type TakeStatus = 'succeeded' | 'running' | 'queued' | 'cancelled' | 'uncertain' | 'removed' | 'failed';

export interface TakeRowProps {
  /** `take 4`. */
  label: string;
  /** Mono facts: `seed 7 · 4.46 s`, `seed auto`. */
  meta?: string | undefined;
  /** Thumbnail URL; a quiet frame otherwise. */
  thumbnail?: string | undefined;
  status?: TakeStatus;
  /** The person kept this take; its clip is never removed to make room. */
  kept?: boolean;
  /** The best take: `★ best` in amber. */
  starred?: boolean;
  selected?: boolean;
  onClick?: (() => void) | undefined;
  /** Deletes the take, asked once, from a control beside the row. */
  onDelete?: (() => Promise<unknown>) | undefined;
  'data-testid'?: string;
}
