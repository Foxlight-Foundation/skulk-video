export interface TryShot {
  title: string;
  body: string;
}

import type { CardEngine } from '../../api';

export interface FirstRunProps {
  /** Metadata for the default card's initial slate. */
  engine?: CardEngine | undefined;
  /** The default card's declared display name. */
  modelName?: string;
  /** The three suggestions; the design's by default. */
  shots?: readonly TryShot[];
  /** A suggestion was picked: its title becomes the prompt. */
  onPick: (prompt: string) => void;
  /** Writing on the surface: the text becomes the prompt, and composing begins. */
  onWrite: (prompt: string) => void;
  /** The fleet card's headline and summary. */
  fleetTitle: string;
  fleetSummary: string;
  fleetState?: 'ready' | 'rendering' | 'offline';
  onFleetDetails?: (() => void) | undefined;
  /** An attachment chip was pressed: compose opens with the reference picker on that role. */
  onAttach?: ((role: 'first_frame' | 'reference') => void) | undefined;
  /** Where the first take will render: `kite6`. */
  renderHost?: string | undefined;
  'data-testid'?: string;
}
