export interface SeedControlProps {
  /** The seed, or `auto` when the plan chooses one. */
  value: number | 'auto';
  /** A locked seed carries across takes. */
  locked?: boolean;
  onNew: () => void;
  onLock: () => void;
  /** Sets a typed seed, or null to let the plan choose (auto). With it, the seed can be typed. */
  onSet?: ((seed: number | null) => void) | undefined;
  'data-testid'?: string;
}
