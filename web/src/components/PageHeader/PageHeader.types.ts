import type { ReactNode } from 'react';

export interface PageHeaderProps {
  /** The display title: `Renders`, `Library`, `Models`. */
  title: string;
  /** One line under the title: `Which weights live on which host.` */
  subtitle?: string | undefined;
  /** Mono facts beside the title: `14 takes · 3 shots · 41 min on fleet`. */
  meta?: string | undefined;
  /** Controls on the right: filters, a search field, a button. */
  actions?: ReactNode;
  'data-testid'?: string;
}
