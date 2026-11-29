/**
 * The modifier a shortcut is pressed with, as its label shows it: Command on
 * Apple devices, Control elsewhere. Both are heard everywhere; the label is
 * the one this machine's keyboard carries.
 */
export const MODIFIER = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.userAgent) ? '⌘' : 'Ctrl ';
