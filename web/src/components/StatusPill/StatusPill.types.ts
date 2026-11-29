/** Operation status words; `resident` is a host with a model resident, no dot. */
export type PillStatus = 'running' | 'succeeded' | 'queued' | 'failed' | 'idle' | 'resident';

export interface StatusPillProps {
  status?: PillStatus;
  /** Text instead of the status word, such as `failed · oom`. */
  label?: string;
  /** Pulse the dot; running pulses by default. */
  live?: boolean | undefined;
  'data-testid'?: string;
}
