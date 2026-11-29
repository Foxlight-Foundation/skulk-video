import type { MouseEventHandler, ReactNode } from 'react';

/** Primary is the one amber action per view; the rest are quiet. */
export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';

export type ButtonSize = 'sm' | 'md';

export interface ButtonProps {
  /** Emphasis; one primary per view, danger is outlined red and never filled. */
  variant?: ButtonVariant;
  /** `sm` for inline card actions. */
  size?: ButtonSize;
  /** Keyboard shortcut shown after the label, such as `⌘↵`. */
  shortcut?: string | undefined;
  disabled?: boolean;
  /** Submit inside a form; a plain button otherwise. */
  type?: 'button' | 'submit';
  onClick?: MouseEventHandler<HTMLButtonElement> | undefined;
  /** The verb, one to three words. */
  children: ReactNode;
  'aria-label'?: string;
  'data-testid'?: string;
}
