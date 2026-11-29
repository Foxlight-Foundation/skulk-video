export interface DeleteTakeProps {
  /** What is being deleted, for the accessible name: `take · seed 7`. */
  title: string;
  /** Deletes the take; the control is busy until it settles. Errors are the caller's to show. */
  onDelete: () => Promise<unknown>;
  /** An icon that arms into a pill, for a tile corner or a row end; a labelled button otherwise. */
  compact?: boolean;
  /** The labelled form's size, matching the buttons beside it. */
  size?: 'sm' | 'md';
  disabled?: boolean;
  'data-testid'?: string;
}
