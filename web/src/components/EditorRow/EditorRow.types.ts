import type { ReactNode } from 'react';

export interface EditorRowProps {
  /** The setting's name, set in the mono label column: `Strength`, `Window`. */
  label: string;
  /** The control and its hint, stacked in the value column. */
  children: ReactNode;
}
