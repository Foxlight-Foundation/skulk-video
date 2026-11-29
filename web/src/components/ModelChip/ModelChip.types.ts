export interface ModelChipProps {
  /** Display name: `MiniMax H3`. */
  name: string;
  /** Short mono badge: `H3`; none when the model's family is not known. */
  abbr?: string | undefined;
  /** Mono placement facts: `int8 · kite6`. */
  meta?: string | undefined;
  /** Opens the model settings. */
  onClick: () => void;
  'data-testid'?: string;
}
