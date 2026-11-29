export interface TakesControlProps {
  /** Renders started together, 1 to 8; above one they form a seed sweep. */
  value: number;
  onChange: (value: number) => void;
  max?: number;
  'data-testid'?: string;
}
