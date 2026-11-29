export interface StepsControlProps {
  /** Sampling steps, 1 to `max`. */
  value: number;
  max?: number;
  /** Steps at or below this run on the fast adapter. */
  fastUpTo?: number;
  onChange: (steps: number) => void;
  'data-testid'?: string;
}
