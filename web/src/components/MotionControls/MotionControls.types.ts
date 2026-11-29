import type { AssetRecord } from '../../api';
import type { DraftReference, WorkflowDraft } from '../../state/composer.types';

/** Motion's opening image and path assets; influence is independent of their bytes. */
export interface MotionControlsProps {
  frames?: number;
  previewRatio?: number;
  previewUrl?: ((digest: string) => string) | undefined;
  value: WorkflowDraft['motion_tracks'];
  assets: readonly AssetRecord[];
  references: readonly DraftReference[];
  onChange: (settings: NonNullable<WorkflowDraft['motion_tracks']>) => void;
  onSource: (role: 'first_frame' | 'motion_tracks', asset: AssetRecord | null) => void;
}
