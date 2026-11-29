export interface RefineReviewProps {
  /** Takes the composed prompt into the writing surface. */
  onUse: (prompt: string) => void;
  /** Called after the operator keeps their own prompt, so a host can close what it opened the review in. */
  onDismiss?: () => void;
  'data-testid'?: string;
}
