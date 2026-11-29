import type { AssetRecord, CardEngine } from '../../api';
import type { DraftReference, WorkflowDraft } from '../../state/composer.types';

/** Card-driven LTX choices; the parent owns the shot and its references. */
export interface LtxControlsProps {
  engine: CardEngine;
  seconds?: number | null;
  aspect?: string | null;
  assetUrl?: ((digest: string) => string) | undefined;
  mode: 't2va' | 'fl2va' | 'ref2va';
  value: WorkflowDraft;
  onChange: (value: WorkflowDraft) => void;
  steps: number | null;
  onSteps: (steps: number | null) => void;
  size: string | null;
  onSize: (size: string | null) => void;
  assets: readonly AssetRecord[];
  references: readonly DraftReference[];
  /** Selects or clears the audio reference or editing source video. */
  onSource: (role: 'reference' | 'source' | 'control' | 'first_frame' | 'motion_tracks' | 'mask', asset: AssetRecord | null) => void;
}
