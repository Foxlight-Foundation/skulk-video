import type { PortType } from '../Port';

export interface PaletteItem {
  id: string;
  /** `Sources`, `Intent`, `Guide`, `Model`, `Take`, `Note`. */
  label: string;
  /** Mono note of what it emits: `media out`, `prompt → prompt`. */
  meta?: string | undefined;
  /** The swatch: the port type it emits, or `none` for a square outline. */
  port?: PortType | 'none';
}

export interface AddNodePaletteProps {
  items: readonly PaletteItem[];
  /** Shown in the header: `TAB`. */
  shortcut?: string | undefined;
  onPick: (id: string) => void;
  'data-testid'?: string;
}
