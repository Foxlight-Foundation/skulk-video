export interface NavItem<Value extends string> {
  label: string;
  value: Value;
  /** A mono count on the right: assets in a filter. */
  count?: number | undefined;
}

export interface NavListProps<Value extends string> {
  items: readonly NavItem<Value>[];
  value: Value;
  onChange: (value: Value) => void;
  /** `sections` navigate (the selected one is the current page); `filters` narrow the view (the selected one is pressed). */
  kind?: 'sections' | 'filters';
  /** Accessible name of the list: `Library filters`, `Settings`. */
  'aria-label': string;
  'data-testid'?: string;
}
