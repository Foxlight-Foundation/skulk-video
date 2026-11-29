export interface MenuItem {
  label: string;
  /** Mono shortcut at the right: `⌘D`, `⌫`. */
  shortcut?: string | undefined;
  /** `danger` reads red: Delete. */
  tone?: 'default' | 'danger';
  disabled?: boolean;
  onSelect: () => void;
}

export interface MenuProps {
  items: readonly MenuItem[];
  /** Accessible name of the menu: `Node actions`. */
  'aria-label': string;
  'data-testid'?: string;
}
