import type { ToastTone } from '../components/Toast';

export interface Notice {
  id: number;
  tone: ToastTone;
  title: string;
  body?: string | undefined;
  /** Label of the one action, when the notice offers one. */
  action?: string | undefined;
  onAction?: (() => void) | undefined;
}

export interface NoticesState {
  notices: Notice[];
  /** Adds a notice and returns its id. A refusal stays until dismissed; any other leaves after `NOTICE_MS`. */
  notify: (notice: Omit<Notice, 'id'>) => number;
  dismiss: (id: number) => void;
}
