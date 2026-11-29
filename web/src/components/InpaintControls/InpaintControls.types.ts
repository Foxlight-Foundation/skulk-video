import type { AssetRecord } from '../../api';
import type { DraftReference, WorkflowDraft } from '../../state/composer.types';

/** Complete-source masked editing; size and source position never resize media. */
export interface InpaintControlsProps {
  value: NonNullable<WorkflowDraft['inpainting']>;
  size: string | null;
  assets: readonly AssetRecord[];
  references: readonly DraftReference[];
  assetUrl?: ((digest: string) => string) | undefined;
  onChange: (value: NonNullable<WorkflowDraft['inpainting']>) => void;
  onSize: (size: string) => void;
  onSource: (role: 'source' | 'mask' | 'first_frame', asset: AssetRecord | null) => void;
  /** The card's frame rate, which the source clip must match. */
  fps?: number | undefined;
  /** The card's shortest allowed canvas edge, which a fitted canvas respects. */
  minShortEdge?: number | null | undefined;
}

/** Browser preview facts are advisory; the worker decodes every actual frame. */
export interface SourcePreview {
  digest: string;
  width: number;
  height: number;
  seconds: number;
}
