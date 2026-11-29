/** `info` is starlight, `live` amber for a finished render, `danger` red. */
export type ToastTone = 'info' | 'live' | 'danger';

export interface ToastProps {
  tone?: ToastTone;
  title: string;
  /** One quiet line under the title: `4.46 s · 2 min 01 on kite6`. */
  body?: string | undefined;
  /** Label of the one action, such as `Open`. */
  action?: string | undefined;
  onAction?: (() => void) | undefined;
  /** Closes the notice; with it the toast carries a close control. */
  onDismiss?: (() => void) | undefined;
  'data-testid'?: string;
}
