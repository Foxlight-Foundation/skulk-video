/** What choosing the model does on the fleet. */
export type ModelAction = 'resident' | 'place' | 'fetch' | 'none';

export interface ModelOption {
  id: string;
  name: string;
  /** Mono variant beside the name: `RESIDENT`, `I2V`. */
  variant?: string | undefined;
  /** Mono description: `video + audio · int8 · kite6`. */
  desc: string;
  /** Mono note on the right: `~5 min`, `PLACE · 2 min`. */
  right: string;
  action?: ModelAction;
}

export interface ModelPickerProps {
  models: readonly ModelOption[];
  value?: string | undefined;
  onPick: (id: string) => void;
  /** Mono shortcut hint in the header: `⌘K`. */
  shortcut?: string;
  /** Focus the dialog when it mounts, for a picker opened from the keyboard. */
  autoFocus?: boolean | undefined;
  'data-testid'?: string;
}
