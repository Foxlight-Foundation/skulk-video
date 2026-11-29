import type { Reference } from '../../api';

export interface ReferencePickerProps {
  /** An asset was chosen for the role, with the time for a keyframe. */
  onAttach: (role: Reference['role'], sha256: string, at?: number) => void;
  onClose: () => void;
  /** An LTX shot: offer only the roles LTX takes, starting at the start frame. */
  ltx?: boolean;
  /** The LTX card can use sound as source audio. */
  sourceAudio?: boolean;
  /** The role the picker opens on, when the person asked for one (the welcome's chips). */
  initialRole?: Reference['role'] | undefined;
  'data-testid'?: string;
}
