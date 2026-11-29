import type { ControlSettingsProps } from '../ControlSettings';

export interface RegionEditorProps extends Omit<ControlSettingsProps, 'noun' | 'strengthHint' | 'windowHint'> {
  /** The painted mask as the library serves it; null when it has left the library. */
  mask: URL | null;
  /** The take the region is cut from, as the library names it. */
  source: string;
  /** Stops regenerating: the mask and its source leave the shot together. */
  onStop: () => void;
  /** The shot also follows a clip; one strength and window steer both. */
  shared: boolean;
}
