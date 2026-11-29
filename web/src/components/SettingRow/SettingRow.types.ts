import type { ReactNode } from 'react';

export interface SettingRowProps {
  /** What the setting is: `Keep model resident between renders`. */
  label: string;
  /** What it does, one line: `Faster takes; holds VRAM on the host.` */
  description?: string | undefined;
  /** The control on the right: a `Toggle`, a `Select`. */
  control: ReactNode;
  'data-testid'?: string;
}
