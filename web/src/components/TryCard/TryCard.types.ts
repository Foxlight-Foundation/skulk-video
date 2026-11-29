export interface TryCardProps {
  /** The mono eyebrow; `TRY` by default. */
  eyebrow?: string;
  /** The shot in one line: `A fox crossing fresh snow at dawn`. */
  title: string;
  /** What it sounds and moves like: `one slow push-in, wind and crunching paws, no music`. */
  body: string;
  /** Fills the prompt with this shot. */
  onPick: () => void;
  'data-testid'?: string;
}
