import type { ReactNode } from 'react';

export interface LegalFooterProps {
  /** The selected card's declared name; MiniMax H3 when no other card is selected. */
  modelName?: string;
  /** A note before the licenses, when a screen has one. The foot makes no claim of its own. */
  children?: ReactNode;
  /** Opens the selected card's license, when it is not MiniMax H3. */
  onLicense?: (() => void) | undefined;
  /** Opens MiniMax H3's license notice, which every view names. */
  onNotice?: (() => void) | undefined;
  'data-testid'?: string;
}
