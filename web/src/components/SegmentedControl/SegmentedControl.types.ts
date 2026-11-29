export interface SegmentedOption<Value extends string> {
  label: string;
  value: Value;
}

export interface SegmentedControlProps<Value extends string> {
  /** Two to five mutually exclusive options. */
  options: readonly SegmentedOption<Value>[];
  value: Value;
  onChange: (value: Value) => void;
  size?: 'sm' | 'md';
  /** `rounded` corners for filters in a page head, `pill` in the top bar. */
  shape?: 'rounded' | 'pill';
  /**
   * Called when the already-selected option is chosen again. A radio fires
   * no change then, so a control whose selection can be departed from (a
   * preset with changes on it) uses this to make the click mean "back to it".
   */
  onReselect?: ((value: Value) => void) | undefined;
  /** Marks the selected option as departed from, with a dot beside its label. */
  departed?: boolean | undefined;
  /** Accessible name of the group: `Mode`. */
  'aria-label': string;
  'data-testid'?: string;
}
