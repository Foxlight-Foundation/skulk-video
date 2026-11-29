import type { Reference } from '../../api';

export interface ComposeProps {
  /** Take the focus into the prompt on mount, caret after the text; the welcome hands over this way. */
  focusPrompt?: boolean;
  /** The prompt took the focus; the hand-over is done. */
  onPromptFocused?: () => void;
  /** Open the reference picker on this role on mount: the welcome's "+ start frame" and "+ audio" chips hand over this way. */
  pickRole?: Reference['role'] | undefined;
  /** The picker opened on `pickRole`; a later mount opens it only when asked again. */
  onPickRoleTaken?: () => void;
}
