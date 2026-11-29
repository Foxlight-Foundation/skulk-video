export type JobStatus = 'running' | 'queued' | 'failed';

export interface JobCardProps {
  /** `Shot 01 · take 2`. */
  title: string;
  /** Mono stage text: `sampling · step 2 of 4`, or the failure reason. */
  stage?: string | undefined;
  /** Progress 0 to 100 while running. */
  pct?: number | undefined;
  /** Mono elapsed time: `18 s`. */
  elapsed?: string | undefined;
  /** Mono estimate as a whole phrase: `about 4 min left`, `about 4 min once it starts`. */
  eta?: string | undefined;
  /** Render host: `kite6`. */
  host?: string | undefined;
  /** Mono footer note: `queued next: take 3 (seed auto)`. */
  next?: string | undefined;
  status?: JobStatus;
  /** Label of the retry action when failed; `Retry` by default. */
  retryLabel?: string;
  onCancel?: (() => void) | undefined;
  onRetry?: (() => void) | undefined;
  'data-testid'?: string;
}
